//! inner <in.wasm> <out.wasm> <main.wasm>
//! A library for Emscripten's dynamic linking that was linked with every symbol visible asks the loader for its own functions
//! and data: 60 000 names that become JavaScript objects at start. This binds them inside the file and exports only what the
//! loader needs. Names that the main program (main.wasm) has too stay as they are: the loader takes those from there.
use anyhow::{anyhow, bail, Result};
use std::collections::{HashMap, HashSet};
use wasm_encoder::reencode::{Error as RErr, Reencode};
use wasm_encoder::*;
use wasmparser::{ElementItems, ElementKind, ExternalKind, Parser, Payload, TypeRef};

struct Map { f: Vec<u32>, g: Vec<u32> }
impl Reencode for Map {
    type Error = std::convert::Infallible;
    fn function_index(&mut self, i: u32) -> Result<u32, RErr<Self::Error>> { Ok(self.f[i as usize]) }
    fn global_index(&mut self, i: u32) -> Result<u32, RErr<Self::Error>> { Ok(self.g[i as usize]) }
}
fn leb(out: &mut Vec<u8>, mut v: u32) { loop { let b = (v & 127) as u8; v >>= 7; if v == 0 { out.push(b); break } out.push(b | 128) } }
fn unleb(d: &[u8], p: &mut usize) -> u32 { let (mut r, mut s) = (0, 0); loop { let b = d[*p]; *p += 1; r |= ((b & 127) as u32) << s; s += 7; if b < 128 { return r } } }

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().collect();
    let (data, main) = (std::fs::read(&a[1])?, std::fs::read(&a[3])?);
    let mut theirs = HashSet::new();
    for p in Parser::new(0).parse_all(&main) { if let Payload::ExportSection(s) = p? { for e in s { theirs.insert(e?.name.to_string()); } } }

    // first look
    let (mut imports, mut exports, mut own_globals, mut listed) = (vec![], HashMap::new(), vec![], vec![]);
    for p in Parser::new(0).parse_all(&data) {
        match p? {
            Payload::ImportSection(s) => for i in s.into_imports() { imports.push(i?) },
            Payload::ExportSection(s) => for e in s { let e = e?; exports.insert(e.name, (e.kind, e.index)); },
            Payload::GlobalSection(s) => for g in s { own_globals.push(g?) },
            Payload::ElementSection(s) => for e in s {
                let e = e?;
                if !matches!(e.kind, ElementKind::Active { .. }) || !listed.is_empty() { bail!("unknown shape of table") }
                match e.items { ElementItems::Functions(l) => for f in l { listed.push(f?) }, _ => bail!("unknown shape of table") }
            },
            _ => {}
        }
    }
    let (nf, ng) = (imports.iter().filter(|i| matches!(i.ty, TypeRef::Func(_))).count() as u32, imports.iter().filter(|i| matches!(i.ty, TypeRef::Global(_))).count() as u32);
    let value = |i: u32| -> Result<i32> { // of an exported place in memory, counted from __memory_base
        let g = own_globals.get((i - ng) as usize).ok_or(anyhow!("global"))?;
        match g.init_expr.get_operators_reader().read()? { wasmparser::Operator::I32Const { value } => Ok(value), _ => bail!("not a number") }
    };
    enum G { Func(u32), Mem(i32) }
    let mut slot: HashMap<u32, u32> = HashMap::new();
    for (k, f) in listed.iter().enumerate() { slot.entry(*f).or_insert(k as u32); }
    let (mut f_new, mut g_new, mut kept, mut inner) = (vec![], vec![], vec![], vec![]); // kept imports; inner: what an import of a global became
    let (mut nf2, mut ng2, mut before) = (0u32, 0u32, listed.len());
    enum F { Import(u32), Own(u32) }
    enum H { Import(u32), Inner(u32) }
    let (mut memory_base, mut table_base) = (None, None);
    for i in &imports {
        let mine = if theirs.contains(i.name) { None } else { exports.get(i.name) };
        match (i.ty, i.module, mine) {
            (TypeRef::Func(_), "env", Some((ExternalKind::Func, k))) if *k >= nf => { f_new.push(F::Own(*k)); continue }
            (TypeRef::Global(_), "GOT.func", Some((ExternalKind::Func, k))) => {
                let n = listed.len() as u32;
                let s = *slot.entry(*k).or_insert(n);
                if s == n { listed.push(*k) }
                g_new.push(H::Inner(inner.len() as u32)); inner.push(G::Func(s)); continue
            }
            (TypeRef::Global(_), "GOT.mem", Some((ExternalKind::Global, k))) if *k >= ng => { g_new.push(H::Inner(inner.len() as u32)); inner.push(G::Mem(value(*k)?)); continue }
            _ => {}
        }
        if let TypeRef::Global(_) = i.ty {
            if i.name == "__memory_base" { memory_base = Some(ng2) }
            if i.name == "__table_base" { table_base = Some(ng2) }
            g_new.push(H::Import(ng2)); ng2 += 1
        }
        if let TypeRef::Func(_) = i.ty { f_new.push(F::Import(nf2)); nf2 += 1 }
        kept.push(*i);
    }
    let (memory_base, table_base) = (memory_base.unwrap(), table_base.unwrap());
    let nfunc = { let mut n = 0; for p in Parser::new(0).parse_all(&data) { if let Payload::FunctionSection(s) = p? { n = s.count() } } n };
    let own = |k: u32| nf2 + k - nf;
    let mut map = Map {
        f: f_new.iter().map(|x| match x { F::Import(k) => *k, F::Own(k) => own(*k) }).chain((0..nfunc).map(|k| nf2 + k)).collect(),
        g: g_new.iter().map(|x| match x { H::Import(k) => *k, H::Inner(k) => ng2 + k }).chain((0..own_globals.len() as u32).map(|k| ng2 + inner.len() as u32 + k)).collect(),
    };
    println!("functions asked for: {} → {nf2}, globals: {} → {ng2}, table {before} → {}", nf, ng, listed.len());
    before = listed.len() - before;

    // second look: write
    let mut m = Module::new();
    macro_rules! same { ($s:expr, $T:ident, $f:ident) => {{ let mut o = $T::new(); map.$f(&mut o, $s).map_err(|e| anyhow!("{e}"))?; m.section(&o); }} }
    let mut code: Option<CodeSection> = None;
    for p in Parser::new(0).parse_all(&data) {
        match p? {
            Payload::CustomSection(c) if c.name() == "dylink.0" => {
                let (d, mut p, mut out) = (c.data(), 0, vec![]);
                while p < d.len() {
                    let kind = d[p]; p += 1;
                    let n = unleb(d, &mut p) as usize;
                    if kind == 1 {
                        let mut q = p; let v: Vec<u32> = (0..4).map(|_| unleb(d, &mut q)).collect();
                        let mut b = vec![]; for x in [v[0], v[1], v[2] + before as u32, v[3]] { leb(&mut b, x) }
                        out.push(1); leb(&mut out, b.len() as u32); out.extend(b);
                    } else { out.push(kind); leb(&mut out, n as u32); out.extend(&d[p..p + n]); }
                    p += n;
                }
                m.section(&CustomSection { name: "dylink.0".into(), data: out.into() });
            }
            Payload::TypeSection(s) => same!(s, TypeSection, parse_type_section),
            Payload::ImportSection(_) => {
                let mut o = ImportSection::new();
                for i in &kept { o.import(i.module, i.name, map.entity_type(i.ty).map_err(|e| anyhow!("{e}"))?); }
                m.section(&o);
            }
            Payload::FunctionSection(s) => same!(s, FunctionSection, parse_function_section),
            Payload::TagSection(s) => same!(s, TagSection, parse_tag_section),
            Payload::GlobalSection(s) => {
                let mut o = GlobalSection::new();
                for g in &inner {
                    let (base, n) = match g { G::Func(k) => (table_base, *k as i32), G::Mem(v) => (memory_base, *v) };
                    o.global(GlobalType { val_type: ValType::I32, mutable: false, shared: false }, &ConstExpr::extended([Instruction::GlobalGet(base), Instruction::I32Const(n), Instruction::I32Add]));
                }
                map.parse_global_section(&mut o, s).map_err(|e| anyhow!("{e}"))?;
                m.section(&o);
            }
            Payload::ExportSection(s) => {
                let mut o = ExportSection::new();
                for e in s { let e = e?; if e.name.starts_with("PyInit_") || e.name.starts_with("gmsh") || ["__wasm_call_ctors", "__wasm_apply_data_relocs"].contains(&e.name) { o.export(e.name, ExportKind::Func, map.f[e.index as usize]); } }
                m.section(&o);
            }
            Payload::StartSection { func, .. } => { m.section(&StartSection { function_index: map.f[func as usize] }); }
            Payload::ElementSection(_) => {
                let l: Vec<u32> = listed.iter().map(|f| map.f[*f as usize]).collect();
                let mut o = ElementSection::new();
                o.active(None, &ConstExpr::global_get(table_base), Elements::Functions(l.into()));
                m.section(&o);
            }
            Payload::DataCountSection { count, .. } => { m.section(&DataCountSection { count }); }
            Payload::CodeSectionStart { .. } => code = Some(CodeSection::new()),
            Payload::CodeSectionEntry(b) => { map.parse_function_body(code.as_mut().unwrap(), b).map_err(|e| anyhow!("{e}"))?; }
            Payload::DataSection(s) => { if let Some(c) = code.take() { m.section(&c); } same!(s, DataSection, parse_data_section) }
            Payload::CustomSection(_) | Payload::Version { .. } | Payload::End(_) => {}
            x => bail!("unknown section {x:?}"),
        }
    }
    std::fs::write(&a[2], m.finish())?;
    Ok(())
}
