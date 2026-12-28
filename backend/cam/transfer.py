"""The second spindle of a lathe: it takes the part, the part is cut off, and the back is machined in the same program.

The order of the steps follows the example of Siemens for a counter spindle (cnc4you, "counter spindle programming"). The codes differ by the
builder of the machine, and each is the user's to change (cam.mach.sub):
  ax            the axis that carries the second spindle, e.g. B or "Z2="
  touch, home   its position where the jaws reach the front of the part, and where it waits
  grip, near    how far the jaws go over the part, and how far before that the feed begins
  sync, unsync  both spindles turn together | alone
  open2, close2   its chuck; the first one holds the bar all the time
  swap, back    the second spindle becomes the one that is programmed | back again
  flip          the control does not turn z round by itself: it is written the other way"""

KEYS = ("ax", "sync", "unsync", "open2", "close2", "swap", "back")
# Haas (G199, G198, G14, G15, M110, M111) as the common example of this family; Siemens as in its own example, whose chuck codes are left open
CODES = {
    "fanuc": ("B", "G199", "G198", "M111", "M110", "G14", "G15"),
    "siemens": ("Z2=", 'COUPDEF(S3,S1,1,1,"NOC","DV")|COUPON(S3,S1)', "COUPOF(S3,S1)|COUPDEL(S3,S1)", "", "", "MIRROR Z0|SETMS(3)", "MIRROR|SETMS(1)"),
    "mazak": ("W", "", "", "", "", "", ""),
}
WORDS = {"ax": "eksen", "sync": "eş dönüşü aç", "unsync": "eş dönüşü kapat", "open2": "karşı aynayı aç", "close2": "karşı aynayı kapat", "swap": "ikinci iş miline geç", "touch": "aynanın parçaya değdiği konum"}


def codes(kind, mach):
    """The words of the machine; raises with the names of those that are still open."""
    own = (mach or {}).get("sub") or {}
    got = {k: str(own[k]) if own.get(k) is not None else d for k, d in zip(KEYS, CODES.get(kind, CODES["mazak"]))}
    got |= {k: own.get(k) for k in ("touch", "home", "grip", "near")}
    got["flip"] = bool(own.get("flip", kind not in ("fanuc", "siemens")))
    if left := [t for k, t in WORDS.items() if got[k] in (None, "")]:
        raise ValueError(f"İkinci iş mili için Tezgah penceresinde eksik değerler var: {', '.join(left)}. Bunlar tezgah üreticisinin kitabında yazar")
    return got


class Transfer:
    def words(self, k):
        for w in self.sub[k].split("|"):
            self.line(w.strip())

    def take_over(self):
        """Before the part is cut off: the second chuck comes, both turn together, it closes, and both hold on until the cut is made."""
        from .post import POSTS
        self.sub = codes(next((q for q, c in POSTS.items() if type(self) is c), ""), self.mach())
        v = lambda k, d: float(self.sub[k] if self.sub[k] not in (None, "") else d)  # noqa: E731
        touch, home, grip, near = v("touch", 0), v("home", 0), v("grip", 10), v("near", 5)
        way = 1 if touch > home else -1
        ax = lambda p: f"{self.sub['ax']}{self.num(p)}"  # noqa: E731
        cut = next(q for q in self.setup["ops"] if q["k"] == "partoff" and not q.get("off"))
        self.home()
        self.say("PARCA AKTARMA: IKINCI IS MILI PARCAYI ALIR")
        self.line("M9")
        self.line("M5")
        self.words("open2")
        self.line(f"G97 S{int(min(500, float(cut.get('smax') or 500)))}", self.spindle(cut, self.tools[cut["tool"]]))
        self.words("sync")
        self.line("G0", ax(touch - way * near))
        self.line(self.minute, "G1", ax(touch + way * grip), f"F{self.num(300, 1)}")
        self.line("G4", self.wait(0.5))
        self.words("close2")
        self.line("G4", self.wait(1))
        self.line(self.turnwise)
        self.at, self.mode, self.fnow = [None] * 3, None, None
        self.note("Parça aktarma: ayna, eş dönüş ve eksen kodları tezgah üreticisine göre değişir ve hiçbir tezgahta denenmedi. İlk seferde parçasız, düşük devirde ve tek satır ile çalıştırın; karşı aynanın konumunu elle doğrulayın")

    def go_on(self):
        """After the cut: the second spindle goes home with the part, and its operations follow."""
        s, r, tilted = self.second[:3]
        self.home()
        self.say("IKINCI IS MILI")
        self.line("M5")
        self.words("unsync")
        home = float(self.sub["home"] or 0)
        self.line("G0", f"{self.sub['ax']}{self.num(home)}")
        self.words("swap")
        q = type(self)({**self.cam, "prog": self.o}, s, r, tilted)
        q.follows, q.out, q.notes = True, self.out, self.notes
        if hasattr(self, "n"):
            q.n = self.n
        q.zs = -1 if self.sub["flip"] else 1
        if q.zs < 0:
            if tilted or any(o["k"] in ("drill", "rotary", "rline") for o in s["ops"] if not o.get("off")):
                raise ValueError(f"{s.get('name')}: ikinci iş milinde canlı takım, ancak kumanda Z eksenini kendisi çeviriyorsa kullanılabilir (Tezgah penceresi, İkinci iş mili)")
            self.note("İkinci iş milinin Z değerleri ters işaretle yazıldı: parçanın yeni alnından ikinci aynaya doğru +Z. Sıfır kaydını buna göre alın")
        q.write()
        if hasattr(self, "n"):
            self.n = q.n
        self.words("back")

__all__ = ["CODES", "Transfer", "codes"]
