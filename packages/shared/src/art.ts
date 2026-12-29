import type { FoodIcon } from "./market";

/** Line icons on a 24 x 24 grid, one path each. */
export const ICONS = {
  "home": "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  "shop": "M4 9l1.5-5h13L20 9 M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9 M5.5 12v8h13v-8 M10 20v-5h4v5",
  "help": "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .8-1 1.7 M12 16.5v.3 M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0",
  "wallet": "M4 7.5h16v12H4z M4 7.5l11-4v4 M14.2 13.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0",
  "chevron": "M9 5l7 7-7 7",
  "check": "M5 12.5l5 5L19 7",
  "clock": "M12 7v5l3.5 2 M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0",
  "back": "M15 5l-7 7 7 7",
  "lock": "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  "minus": "M5 12h14",
  "plus": "M12 5v14 M5 12h14",
  "pin": "M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z M9.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
  "bell": "M6 17V11a6 6 0 0 1 12 0v6l2 1H4z M10 21h4",
  "search": "M16 16l5 5 M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0",
  "filter": "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M14 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M6 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  "map": "M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z M9 4v13.5 M15 6.5V20",
  "bag": "M5 8h14l1 12H4z M9 8V6a3 3 0 0 1 6 0v2",
  "user": "M4 21c1-5 4-7 8-7s7 2 8 7 M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
  "heart": "M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z",
  "send": "M20 4L4 11l7 2 2 7z",
  "star": "M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 17l-5.3 2.9 1.1-6L3.4 9.8l6-.8z",
  "refresh": "M5 11a7 7 0 0 1 12-4l2 2 M19 4v5h-5 M19 13a7 7 0 0 1-12 4l-2-2 M5 20v-5h5",
  "camera": "M4 8h4l1.5-3h5L16 8h4v11H4z M8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0",
  "x": "M6 6l12 12 M18 6L6 18",
  "phone": "M6 3h4l1.5 5-2.5 2a11 11 0 0 0 5 5l2-2.5 5 1.5v4c0 1-1 2-2 2C11 20 4 13 4 5c0-1 1-2 2-2z",
  "doc": "M6 3h8l4 4v14H6z M9 12h6 M9 16h6"
} as const;
export type IconName = keyof typeof ICONS;

/** Food drawings on a 120 x 120 grid (SVG markup, no outer tag). */
export const FOOD_ART: Record<FoodIcon, string> = {
  "fatayer": "<path d=\"M14 80L62 26l44 54z\" fill=\"#D98A2B\"/><path d=\"M14 80h92v12c0 3-2 5-5 5H19c-3 0-5-2-5-5z\" fill=\"#A85B17\"/><path d=\"M27 73l36-40 M43 76l25-36 M62 77l10-31 M82 77l-6-26\" stroke=\"#F6C46A\" stroke-width=\"5\" stroke-linecap=\"round\" fill=\"none\"/><path d=\"M18 86h84 M20 92h80\" stroke=\"#E8A94C\" stroke-width=\"2.500\"/>",
  "tamees": "<ellipse cx=\"50\" cy=\"78\" rx=\"42\" ry=\"20\" fill=\"#C98A3A\"/><ellipse cx=\"50\" cy=\"70\" rx=\"42\" ry=\"20\" fill=\"#E9BE72\"/><ellipse cx=\"50\" cy=\"60\" rx=\"42\" ry=\"20\" fill=\"#F6D898\"/><path d=\"M50 60c5-2 9 1 7 5-4 6-20 4-21-4 0-9 18-13 30-8 13 5 11 17-2 20\" fill=\"none\" stroke=\"#B87426\" stroke-width=\"3.500\" stroke-linecap=\"round\"/><path d=\"M66 74h46c0 16-8 26-23 26S66 90 66 74z\" fill=\"#FFFFFF\"/><ellipse cx=\"89\" cy=\"74\" rx=\"23\" ry=\"8\" fill=\"#D9A520\"/><circle cx=\"82\" cy=\"73\" r=\"3\" fill=\"#D8542B\"/><circle cx=\"95\" cy=\"75\" r=\"3\" fill=\"#3B8A3E\"/>",
  "kabsa": "<path d=\"M18 62c4-26 22-36 42-36s38 10 42 36z\" fill=\"#F7D98B\"/><path d=\"M33 50l7-4 M47 38l8 2 M60 52l8-4 M78 44l6 5 M44 56l7-1 M70 34l6 3 M88 56l5-1\" stroke=\"#E08A1E\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M56 46c4-13 22-15 27-4 4 10-6 17-15 15l-9 7-6-6z\" fill=\"#8E3B12\"/><circle cx=\"53\" cy=\"63\" r=\"5\" fill=\"#FFF3DA\"/><path d=\"M30 44c5-6 10-5 12-2-3 5-8 6-12 2z\" fill=\"#3B8A3E\"/><path d=\"M12 62h96c0 22-16 38-48 38S12 84 12 62z\" fill=\"#B9502B\"/><path d=\"M12 62h96l-2 9H14z\" fill=\"#DB7645\"/>",
  "bread": "<path d=\"M20 50c-10-4-8-24 10-24h54c20 0 22 20 10 24v42c0 4-2 6-6 6H26c-4 0-6-2-6-6z\" fill=\"#A85B17\"/><path d=\"M28 52c-9-4-6-19 7-19h36c14 0 16 15 7 19v38H28z\" fill=\"#FBE3B0\"/><path d=\"M40 50v30 M54 46v34 M67 50v30\" stroke=\"#EBC47C\" stroke-width=\"3.500\" stroke-linecap=\"round\"/>",
  "cake": "<path d=\"M14 54l62-24c16 2 28 10 30 24z\" fill=\"#FFF3DA\"/><path d=\"M14 54h92v40H14z\" fill=\"#6A2C18\"/><path d=\"M14 68h92v8H14z\" fill=\"#FFF3DA\"/><circle cx=\"32\" cy=\"86\" r=\"3.500\" fill=\"#E9A92B\"/><circle cx=\"58\" cy=\"61\" r=\"3\" fill=\"#E9A92B\"/><circle cx=\"80\" cy=\"86\" r=\"3.500\" fill=\"#C8321F\"/><circle cx=\"90\" cy=\"61\" r=\"3\" fill=\"#C8321F\"/><circle cx=\"68\" cy=\"36\" r=\"9\" fill=\"#C8321F\"/><path d=\"M68 27c1-7 5-10 10-11\" stroke=\"#3B8A3E\" stroke-width=\"3\" fill=\"none\" stroke-linecap=\"round\"/>"
};

export const LOGO_PATH = "M4 6h9v9h8v8h8v8h7v5H4z";
