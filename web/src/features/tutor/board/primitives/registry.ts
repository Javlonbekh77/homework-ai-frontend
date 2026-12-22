/**
 * Primitivlar roʻyxati. Yangi "gʻisht" qoʻshish = bitta komponent fayli + shu yerda bitta qator
 * (+ scenario.ts sxemasida bitta qator). mascot, focus, erase, clear — doska darajasida (Board.tsx).
 */
import type { ComponentType } from "react";
import type { Drawable } from "../engine";
import type { PrimitiveProps } from "./common";
import { WriteMath } from "./WriteMath";
import { WriteText } from "./WriteText";
import { Transform } from "./Transform";
import { Box, CrossOut, Highlight, Underline } from "./Marks";
import { Arrow, Line, Point } from "./Arrow";
import { FractionBar, NumberLine, PercentGrid } from "./Charts";
import { Angle, Shape } from "./Geometry";
import { Note } from "./Note";
import { Sticker } from "./Sticker";
import { Pizza } from "./Pizza";
import { Scale } from "./Scale";

type Registry = { [D in Drawable["do"]]: ComponentType<PrimitiveProps<Extract<Drawable, { do: D }>>> };

export const PRIMITIVES: Registry = {
  write_text: WriteText,
  write_math: WriteMath,
  transform: Transform,
  highlight: Highlight,
  underline: Underline,
  cross_out: CrossOut,
  box: Box,
  arrow: Arrow,
  line: Line,
  point: Point,
  number_line: NumberLine,
  fraction_bar: FractionBar,
  percent_grid: PercentGrid,
  shape: Shape,
  angle: Angle,
  note: Note,
  sticker: Sticker,
  pizza: Pizza,
  scale: Scale,
};

/** yozuvdan oldin (ostida) chiziladiganlar */
export const UNDERLAY = new Set<Drawable["do"]>(["highlight"]);
