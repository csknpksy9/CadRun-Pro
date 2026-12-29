import * as R from "react/jsx-dev-runtime";
import { said } from "./jsx-runtime";

export const Fragment = R.Fragment;
export const jsxDEV = (type, props, ...more) => R.jsxDEV(type, said(type, props), ...more);
