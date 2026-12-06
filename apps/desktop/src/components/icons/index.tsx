import type { ImgHTMLAttributes } from "react";

export type IconName =
  | "home"
  | "schedule"
  | "groups"
  | "subjects"
  | "teachers"
  | "generate"
  | "import"
  | "export"
  | "manual"
  | "archive"
  | "upload"
  | "plus"
  | "chevron-down"
  | "help"
  | "collapse"
  | "expand"
  | "arrow-down-to-line"
  | "arrow-right-left"
  | "alert-circle"
  | "alert-triangle"
  | "ban"
  | "book-open"
  | "calendar-days"
  | "check"
  | "check-circle-2"
  | "clock"
  | "cpu"
  | "download"
  | "eye"
  | "file-spreadsheet"
  | "file-text"
  | "folder-open"
  | "git-compare"
  | "graduation-cap"
  | "grip-vertical"
  | "history"
  | "info"
  | "layers"
  | "loader-2"
  | "lock"
  | "pin"
  | "pin-off"
  | "pencil"
  | "play"
  | "refresh-cw"
  | "rotate-ccw"
  | "save"
  | "send"
  | "table"
  | "trash-2"
  | "users"
  | "x";

type PlumpyIconProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "alt" | "src"> & {
  name: IconName;
};

const plumpyAssets = import.meta.glob<string>("./assets/*.png", {
  eager: true,
  import: "default",
  query: "?url",
});

const PLUMPY_ICONS: Record<IconName, string> = {
  home: "home",
  schedule: "calendar",
  groups: "conference-call",
  subjects: "book",
  teachers: "teacher",
  generate: "idea",
  import: "upload",
  export: "download",
  manual: "book",
  archive: "archive",
  upload: "upload",
  plus: "plus",
  "chevron-down": "chevron-down",
  help: "question",
  collapse: "collapse",
  expand: "expand",
  "arrow-down-to-line": "download",
  "arrow-right-left": "swap",
  "alert-circle": "information",
  "alert-triangle": "error",
  ban: "cancel",
  "book-open": "book",
  "calendar-days": "calendar",
  check: "checkmark",
  "check-circle-2": "checked",
  clock: "clock",
  cpu: "chip",
  download: "download",
  eye: "visible",
  "file-spreadsheet": "table",
  "file-text": "document",
  "folder-open": "document",
  "git-compare": "compare",
  "graduation-cap": "graduation-cap",
  "grip-vertical": "move",
  history: "time",
  info: "info",
  layers: "layers",
  "loader-2": "refresh",
  lock: "lock",
  pin: "pin",
  "pin-off": "unpin",
  pencil: "pencil",
  play: "play",
  "refresh-cw": "refresh",
  "rotate-ccw": "undo",
  save: "save",
  send: "paper-plane",
  table: "table",
  "trash-2": "trash",
  users: "conference-call",
  x: "cancel",
};

export function UpchronosIcon({
  name,
  className,
  "aria-hidden": ariaHidden,
  ...props
}: PlumpyIconProps) {
  const assetName = PLUMPY_ICONS[name];
  const src = plumpyAssets[`./assets/${assetName}.png`];
  if (!src) return null;

  return (
    <img
      {...props}
      src={src}
      alt=""
      aria-hidden={ariaHidden ?? true}
      className={className ? `plumpy-icon ${className}` : "plumpy-icon"}
      draggable={false}
    />
  );
}

function makeIcon(name: IconName) {
  function Icon(props: Omit<PlumpyIconProps, "name">) {
    return <UpchronosIcon {...props} name={name} />;
  }
  return Icon;
}

export const Archive = makeIcon("archive");
export const ArrowDownToLine = makeIcon("arrow-down-to-line");
export const ArrowRightLeft = makeIcon("arrow-right-left");
export const AlertCircle = makeIcon("alert-circle");
export const AlertTriangle = makeIcon("alert-triangle");
export const Ban = makeIcon("ban");
export const BookOpen = makeIcon("book-open");
export const CalendarDays = makeIcon("calendar-days");
export const Check = makeIcon("check");
export const CheckCircle2 = makeIcon("check-circle-2");
export const Clock = makeIcon("clock");
export const Cpu = makeIcon("cpu");
export const Download = makeIcon("download");
export const Eye = makeIcon("eye");
export const FileSpreadsheet = makeIcon("file-spreadsheet");
export const FileText = makeIcon("file-text");
export const FolderOpen = makeIcon("folder-open");
export const GitCompare = makeIcon("git-compare");
export const GraduationCap = makeIcon("graduation-cap");
export const GripVertical = makeIcon("grip-vertical");
export const History = makeIcon("history");
export const Info = makeIcon("info");
export const Layers = makeIcon("layers");
export const Loader2 = makeIcon("loader-2");
export const Lock = makeIcon("lock");
export const Pin = makeIcon("pin");
export const PinOff = makeIcon("pin-off");
export const Pencil = makeIcon("pencil");
export const Play = makeIcon("play");
export const Plus = makeIcon("plus");
export const RefreshCw = makeIcon("refresh-cw");
export const RotateCcw = makeIcon("rotate-ccw");
export const Save = makeIcon("save");
export const Send = makeIcon("send");
export const Table = makeIcon("table");
export const Trash2 = makeIcon("trash-2");
export const Upload = makeIcon("upload");
export const Users = makeIcon("users");
export const X = makeIcon("x");
