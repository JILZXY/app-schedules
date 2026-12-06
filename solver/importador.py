"""Importador local de archivos .xlsx (openpyxl / XML stdlib) y .csv.

Responsabilidad única:
  - Leer y validar archivos locales sin conexión ni dependencias web.
  - Normalizar encabezados, nombres de docentes e intervalos de disponibilidad.
  - Devolver vista previa, errores por fila, registros normalizados y plantillas.
  - Nunca escribe en SQLite ni contiene UI.

Protocolo CLI (stdin JSON -> stdout JSON):
  Acción "inspect":
    Entrada: { "accion": "inspect", "ruta": "...", "tipo": "...", "hoja_encuentros"?: str,
               "hoja_disponibilidad"?: str, "hoja"?: str,
               "mapeos"?: { <nombre_hoja>: { <campo>: <col_archivo|null> } },
               "lector_forzado"?: "openpyxl" | "stdlib" }
  Acción "template":
    Entrada: { "accion": "template", "tipo": "...", "formato": "xlsx" | "csv",
               "ruta_destino": "..." }
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import sys
import unicodedata
import zipfile
from dataclasses import dataclass
from typing import Any
import xml.etree.ElementTree as ET

try:
    import openpyxl  # type: ignore
except ImportError:  # pragma: no cover - respaldo stdlib disponible
    openpyxl = None


DIAS_NOMBRES = [
    ("lunes", 1, "Lunes"),
    ("martes", 2, "Martes"),
    ("miercoles", 3, "Miércoles"),
    ("jueves", 4, "Jueves"),
    ("viernes", 5, "Viernes"),
]

INTERVALO_RE = re.compile(
    r"^\s*(\d{1,2})(?::(\d{2}))?\s*(?:-|–|—|a)\s*(\d{1,2})(?::(\d{2}))?\s*$",
    re.IGNORECASE,
)


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def normalize_person_name(raw: Any) -> str:
    if raw is None:
        return ""
    cleaned = " ".join(str(raw).strip().split())
    return strip_accents(cleaned).upper()


def clean_display_text(raw: Any) -> str:
    if raw is None:
        return ""
    return " ".join(str(raw).strip().split())


def normalize_header(raw: Any) -> str:
    if raw is None:
        return ""
    text = strip_accents(str(raw)).upper()
    return re.sub(r"[^A-Z0-9]", "", text)


def normalize_periodo(raw: Any) -> tuple[str, int]:
    text = clean_display_text(raw)
    if not text:
        raise ValueError("El periodo es obligatorio.")
    # Acepta formatos como "01", "1", "1.0" provenientes de Excel numérico.
    if re.fullmatch(r"\d+\.0+", text):
        text = text.split(".", 1)[0]
    try:
        num = int(text)
    except ValueError as exc:
        raise ValueError(f"Periodo inválido '{text}': debe ser un entero positivo (ej. 01, 04, 07).") from exc
    if num < 1 or num > 99:
        raise ValueError(f"Periodo fuera de rango '{num}': debe estar entre 1 y 99.")
    return f"{num:02d}", num


def parse_periodos_list(raw: Any) -> list[int]:
    text = clean_display_text(raw)
    if not text:
        return []
    tokens = [t.strip() for t in re.split(r"[,;/|]+", text) if t.strip()]
    periodos: set[int] = set()
    for tok in tokens:
        _, num = normalize_periodo(tok)
        periodos.add(num)
    return sorted(periodos)


def parse_contrato(raw: Any) -> str:
    text = normalize_header(raw)
    if not text:
        return "PA"
    if "PTC" in text or "TIEMPOCOMPLETO" in text:
        return "PTC"
    if "PA" in text or "ASIGNATURA" in text or "HORACLASE" in text:
        return "PA"
    raise ValueError(f"Contrato inválido '{clean_display_text(raw)}': se esperaba PTC o PA.")


def parse_disponibilidad_celda(raw: Any, dia_label: str) -> set[int]:
    """Convierte '08 - 09, 09 - 10, 12 - 13' en horas {1..8} (08:00-16:00).

    Celda vacía => conjunto vacío (día no disponible).
    """
    text = clean_display_text(raw)
    if not text:
        return set()

    hours: set[int] = set()
    tokens = [tok.strip() for tok in re.split(r"[,;]+", text) if tok.strip()]
    if not tokens:
        return set()

    for tok in tokens:
        match = INTERVALO_RE.match(tok)
        if not match:
            raise ValueError(
                f"Disponibilidad [{dia_label}] mal formada: '{tok}'. Usa intervalos como '08 - 09, 09 - 10'."
            )
        start_h = int(match.group(1))
        start_m = int(match.group(2) or "0")
        end_h = int(match.group(3))
        end_m = int(match.group(4) or "0")

        if start_m != 0 or end_m != 0:
            raise ValueError(
                f"Disponibilidad [{dia_label}] fuera de bloques exactos: '{tok}'. Solo se permiten horas en punto (08:00–16:00)."
            )
        if start_h < 8 or end_h > 16 or start_h >= end_h:
            raise ValueError(
                f"Disponibilidad [{dia_label}] fuera de 08:00–16:00: '{tok}'."
            )
        for h in range(start_h, end_h):
            # Hora 1 = 08:00-09:00 ... Hora 8 = 15:00-16:00
            hours.add(h - 7)

    return hours


# ---------- Lectores locales (.xlsx y .csv) ----------


def _col_letters_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _read_xlsx_stdlib(path: str) -> dict[str, list[list[Any]]]:
    """Lector OOXML puro con zipfile + ElementTree (sin red ni dependencias)."""
    sheets: dict[str, list[list[Any]]] = {}
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [
                        t.text or ""
                        for t in si.iter()
                        if t.tag.endswith("}t") or t.tag == "t"
                    ]
                    shared_strings.append("".join(parts))

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map: dict[str, str] = {}
        for rel in rels_root:
            r_id = rel.attrib.get("Id")
            target = rel.attrib.get("Target", "")
            if r_id and target:
                clean_target = target.lstrip("/")
                if not clean_target.startswith("xl/"):
                    clean_target = f"xl/{clean_target}"
                rel_map[r_id] = clean_target

        for sheet_el in wb_root.iter():
            if not (sheet_el.tag.endswith("}sheet") or sheet_el.tag == "sheet"):
                continue
            sheet_name = sheet_el.attrib.get("name", "Hoja")
            r_id = None
            for k, v in sheet_el.attrib.items():
                if k.endswith("}id") or k == "r:id":
                    r_id = v
                    break
            target_path = rel_map.get(r_id or "")
            if not target_path or target_path not in names:
                continue

            ws_root = ET.fromstring(zf.read(target_path))
            rows_out: list[list[Any]] = []
            for row_el in ws_root.iter():
                if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                    continue
                row_cells: dict[int, Any] = {}
                max_col = -1
                fallback_col = 0
                for c_el in row_el:
                    if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                        continue
                    ref = c_el.attrib.get("r", "")
                    col_idx = _col_letters_to_index(ref) if ref else fallback_col
                    fallback_col = col_idx + 1
                    c_type = c_el.attrib.get("t", "")

                    val: Any = None
                    if c_type == "inlineStr":
                        parts = [
                            t.text or ""
                            for t in c_el.iter()
                            if t.tag.endswith("}t") or t.tag == "t"
                        ]
                        val = "".join(parts)
                    else:
                        v_el = next(
                            (ch for ch in c_el if ch.tag.endswith("}v") or ch.tag == "v"),
                            None,
                        )
                        if v_el is not None and v_el.text is not None:
                            raw_v = v_el.text
                            if c_type == "s":
                                idx = int(raw_v)
                                val = shared_strings[idx] if 0 <= idx < len(shared_strings) else ""
                            elif c_type == "b":
                                val = raw_v == "1"
                            else:
                                val = raw_v
                    if val is not None and str(val) != "":
                        row_cells[col_idx] = val
                        if col_idx > max_col:
                            max_col = col_idx
                if max_col >= 0:
                    row_list = [row_cells.get(i, "") for i in range(max_col + 1)]
                    rows_out.append(row_list)
                else:
                    rows_out.append([])
            sheets[sheet_name] = rows_out
    return sheets


def _read_xlsx_openpyxl(path: str) -> dict[str, list[list[Any]]]:
    assert openpyxl is not None
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        sheets: dict[str, list[list[Any]]] = {}
        for name in wb.sheetnames:
            ws = wb[name]
            rows_out: list[list[Any]] = []
            for row in ws.iter_rows(values_only=True):
                rows_out.append(["" if v is None else v for v in row])
            sheets[name] = rows_out
        return sheets
    finally:
        wb.close()


def read_xlsx_sheets(
    path: str, lector_forzado: str | None = None
) -> dict[str, list[list[Any]]]:
    if lector_forzado == "stdlib" or openpyxl is None:
        return _read_xlsx_stdlib(path)
    if lector_forzado == "openpyxl":
        return _read_xlsx_openpyxl(path)
    return _read_xlsx_openpyxl(path)


def read_csv_sheet(path: str) -> tuple[dict[str, list[list[Any]]], str, str]:
    with open(path, "rb") as fh:
        raw_bytes = fh.read()

    encoding = "utf-8"
    text: str | None = None
    for candidate in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw_bytes.decode(candidate)
            encoding = "utf-8" if candidate.startswith("utf-8") else "latin-1"
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw_bytes.decode("latin-1", errors="replace")
        encoding = "latin-1"

    first_lines = "\n".join(text.splitlines()[:5])
    comma_count = first_lines.count(",")
    semi_count = first_lines.count(";")
    delimiter = ";" if semi_count > comma_count else ","

    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    rows = [[cell for cell in row] for row in reader]
    return {"CSV": rows}, encoding, delimiter


# ---------- Mapeo de columnas ----------


FIELD_ALIASES: dict[str, dict[str, list[str]]] = {
    "encuentros": {
        "pe": ["PE", "PROGRAMA", "PROGRAMAEDUCATIVO", "CARRERA"],
        "periodo": ["PERIODO", "GRADO", "CUATRIMESTRE", "SEMESTRE"],
        "grupo": ["GRUPO", "LETRA"],
        "asignatura": ["ASIGNATURA", "ASIGNATURA1", "MATERIA", "NOMBREMATERIA", "NOMBREASIGNATURA"],
        "docente": ["NOMBRECOMPLETO", "DOCENTE", "PROFESOR", "MAESTRO", "NOMBREDOCENTE"],
        "horas": ["HS", "HORAS", "HORASSEMANALES", "HORASCLASE", "CARGA"],
        "contrato": ["DOCENTECONTRATO", "CONTRATO", "TIPOCONTRATO"],
        "tipo": ["TIPO"],
        "grupo_acoplado": ["GRUPOACOPLADO"],
    },
    "docentes_disponibilidad": {
        "apellidos": ["APELLIDOS", "APELLIDO"],
        "nombre": ["NOMBRE", "NOMBRES"],
        "nombre_completo": ["NOMBRECOMPLETO", "DOCENTE", "PROFESOR"],
        "correo": ["CORREO", "EMAIL", "CORREOELECTRONICO", "DIRECCIONDECORREOELECTRONICO"],
        "contrato": ["CONTRATO", "DOCENTECONTRATO", "TIPOCONTRATO"],
        "lunes": ["DISPONIBILIDADLUNES", "LUNES", "LUN"],
        "martes": ["DISPONIBILIDADMARTES", "MARTES", "MAR"],
        "miercoles": ["DISPONIBILIDADMIERCOLES", "MIERCOLES", "MIE"],
        "jueves": ["DISPONIBILIDADJUEVES", "JUEVES", "JUE"],
        "viernes": ["DISPONIBILIDADVIERNES", "VIERNES", "VIE"],
        "hd": ["HD", "HORASDISPONIBLES"],
        "ha": ["HA", "HORASASIGNADAS"],
        "holgura": ["HOLGURA"],
        "comentarios": ["COMENTARIOS", "COMENTARIO", "OBSERVACIONES", "NOTAS"],
        "color": ["COLOR"],
    },
    "grupos": {
        "pe": ["PE", "PROGRAMA", "PROGRAMAEDUCATIVO", "CARRERA"],
        "periodo": ["PERIODO", "GRADO", "CUATRIMESTRE", "SEMESTRE"],
        "grupo": ["GRUPO", "LETRA"],
    },
    "asignaturas": {
        "nombre": ["NOMBRE", "ASIGNATURA", "ASIGNATURA1", "MATERIA"],
        "periodos": ["PERIODOS", "PERIODO", "GRADO", "CUATRIMESTRE"],
        "color": ["COLOR"],
    },
    "docentes": {
        "nombre": ["NOMBRE", "NOMBRECOMPLETO", "DOCENTE"],
        "apellidos": ["APELLIDOS", "APELLIDO"],
        "contrato": ["CONTRATO", "DOCENTECONTRATO", "TIPOCONTRATO"],
        "correo": ["CORREO", "EMAIL", "CORREOELECTRONICO"],
        "color": ["COLOR"],
        "comentarios": ["COMENTARIOS", "COMENTARIO", "OBSERVACIONES"],
    },
}

FIELD_REQUIREMENTS: dict[str, tuple[list[str], list[str]]] = {
    "encuentros": (
        ["pe", "periodo", "grupo", "asignatura", "docente", "horas"],
        ["contrato", "tipo", "grupo_acoplado"],
    ),
    "docentes_disponibilidad": (
        ["nombre"],
        [
            "apellidos",
            "nombre_completo",
            "correo",
            "contrato",
            "lunes",
            "martes",
            "miercoles",
            "jueves",
            "viernes",
            "hd",
            "ha",
            "holgura",
            "comentarios",
            "color",
        ],
    ),
    "grupos": (["pe", "periodo", "grupo"], []),
    "asignaturas": (["nombre"], ["periodos", "color"]),
    "docentes": (["nombre"], ["apellidos", "contrato", "correo", "color", "comentarios"]),
}


def extract_headers_and_rows(raw_rows: list[list[Any]]) -> tuple[int, list[str], list[tuple[int, list[Any]]]]:
    """Localiza la fila de encabezados (primera fila no vacía) y devuelve (header_row_num, headers, rows)."""
    for idx, row in enumerate(raw_rows):
        if any(clean_display_text(cell) for cell in row):
            headers: list[str] = []
            seen: dict[str, int] = {}
            for col_i, cell in enumerate(row):
                base = clean_display_text(cell) or f"Columna_{col_i + 1}"
                count = seen.get(base, 0)
                seen[base] = count + 1
                headers.append(base if count == 0 else f"{base} ({count + 1})")
            data_rows: list[tuple[int, list[Any]]] = []
            for r_i in range(idx + 1, len(raw_rows)):
                r_vals = raw_rows[r_i]
                if any(clean_display_text(v) for v in r_vals):
                    data_rows.append((r_i + 1, r_vals))
            return idx + 1, headers, data_rows
    return 1, [], []


def propose_mapping(
    tipo_hoja: str,
    headers: list[str],
    user_mapping: dict[str, str | None] | None = None,
) -> dict[str, str | None]:
    aliases = FIELD_ALIASES[tipo_hoja]
    norm_headers = [(h, normalize_header(h)) for h in headers]
    mapping: dict[str, str | None] = {}

    used_cols: set[str] = set()
    for field, alias_list in aliases.items():
        if user_mapping and field in user_mapping:
            chosen = user_mapping[field]
            mapping[field] = chosen if chosen in headers else None
            if mapping[field]:
                used_cols.add(mapping[field] or "")
            continue

        matched: str | None = None
        for alias in alias_list:
            for orig, norm in norm_headers:
                if orig in used_cols:
                    continue
                if norm == alias:
                    matched = orig
                    break
            if matched:
                break
        if matched is None and tipo_hoja == "docentes_disponibilidad":
            # Soporte flexible para encabezados tipo "DISPONIBILIDAD [Lunes]" con prefijos extra
            for alias in alias_list:
                if alias in ("LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES"):
                    continue
                for orig, norm in norm_headers:
                    if orig in used_cols:
                        continue
                    if alias in norm and len(alias) >= 5:
                        matched = orig
                        break
                if matched:
                    break
        mapping[field] = matched
        if matched:
            used_cols.add(matched)
    return mapping


def _cell_by_col(headers: list[str], row: list[Any], col_name: str | None) -> Any:
    if not col_name:
        return ""
    try:
        idx = headers.index(col_name)
    except ValueError:
        return ""
    return row[idx] if idx < len(row) else ""


def _score_sheet_for_encuentros(headers: list[str]) -> int:
    norms = {normalize_header(h) for h in headers}
    score = 0
    for candidates in FIELD_ALIASES["encuentros"].values():
        if any(c in norms for c in candidates):
            score += 1
    return score


def _score_sheet_for_disponibilidad(headers: list[str]) -> int:
    norms = {normalize_header(h) for h in headers}
    score = 0
    for day_key in ("lunes", "martes", "miercoles", "jueves", "viernes"):
        if any(c in norms for c in FIELD_ALIASES["docentes_disponibilidad"][day_key]):
            score += 2
    if any("DISPONIBILIDAD" in n for n in norms):
        score += 3
    return score


# ---------- Procesadores por tipo de hoja ----------


@dataclass
class SheetProcessResult:
    preview: dict[str, Any]
    records: list[dict[str, Any]]
    blocking_errors: list[str]


def _process_encuentros_sheet(
    sheet_name: str,
    raw_rows: list[list[Any]],
    user_mapping: dict[str, str | None] | None,
) -> SheetProcessResult:
    _, headers, data_rows = extract_headers_and_rows(raw_rows)
    mapping = propose_mapping("encuentros", headers, user_mapping)
    req_fields, opt_fields = FIELD_REQUIREMENTS["encuentros"]

    errors: list[dict[str, Any]] = []
    blocking: list[str] = []
    missing_cols = [f for f in req_fields if not mapping.get(f)]
    if missing_cols:
        blocking.append(
            f"Hoja '{sheet_name}': faltan columnas requeridas sin mapear ({', '.join(missing_cols)})."
        )

    records: list[dict[str, Any]] = []
    muestra: list[dict[str, Any]] = []
    seen_keys: dict[tuple[str, str, str, str], int] = {}
    group_hours: dict[str, int] = {}

    if not missing_cols:
        for row_num, row in data_rows:
            pe = clean_display_text(_cell_by_col(headers, row, mapping["pe"]))
            periodo_raw = _cell_by_col(headers, row, mapping["periodo"])
            letra = clean_display_text(_cell_by_col(headers, row, mapping["grupo"])).upper()
            asig = clean_display_text(_cell_by_col(headers, row, mapping["asignatura"]))
            doc = clean_display_text(_cell_by_col(headers, row, mapping["docente"]))
            horas_raw = _cell_by_col(headers, row, mapping["horas"])
            contrato_raw = _cell_by_col(headers, row, mapping.get("contrato"))
            tipo_raw = clean_display_text(_cell_by_col(headers, row, mapping.get("tipo")))
            grupo_acoplado = clean_display_text(_cell_by_col(headers, row, mapping.get("grupo_acoplado"))) or None
            tipo_normalizado = normalize_person_name(tipo_raw)
            es_tutoria = tipo_normalizado in ("TUTORIA", "TUTORIA GRUPAL") or (
                not tipo_normalizado and "TUTORIA" in normalize_person_name(asig)
            )

            row_ok = True
            if not pe:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "PE", "mensaje": "PE es obligatorio."})
                row_ok = False
            try:
                periodo_fmt, periodo_num = normalize_periodo(periodo_raw)
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "PERIODO", "mensaje": str(exc)})
                periodo_fmt, periodo_num = "", 0
                row_ok = False
            if not letra:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "GRUPO", "mensaje": "GRUPO/Letra es obligatorio."})
                row_ok = False
            if not asig:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "ASIGNATURA", "mensaje": "ASIGNATURA es obligatoria."})
                row_ok = False
            if not doc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "DOCENTE", "mensaje": "NOMBRE COMPLETO del docente es obligatorio."})
                row_ok = False

            horas = 0
            horas_txt = clean_display_text(horas_raw)
            if re.fullmatch(r"\d+\.0+", horas_txt):
                horas_txt = horas_txt.split(".", 1)[0]
            try:
                horas = int(horas_txt)
                if horas < 1 or horas > 8:
                    raise ValueError()
            except ValueError:
                errors.append({
                    "hoja": sheet_name,
                    "fila": row_num,
                    "campo": "# HS",
                    "mensaje": f"Horas inválidas '{clean_display_text(horas_raw)}': debe ser un entero entre 1 y 8.",
                })
                row_ok = False

            try:
                contrato = parse_contrato(contrato_raw)
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "DOCENTE.CONTRATO", "mensaje": str(exc)})
                contrato = "PA"
                row_ok = False

            if row_ok:
                key = (pe.upper(), periodo_fmt, letra, normalize_person_name(asig))
                if key in seen_keys:
                    errors.append({
                        "hoja": sheet_name,
                        "fila": row_num,
                        "campo": "CLAVE",
                        "mensaje": f"Encuentro duplicado en el archivo (ya visto en fila {seen_keys[key]}): {pe}.{periodo_fmt}.{letra} · {asig}.",
                    })
                    continue
                seen_keys[key] = row_num
                grupo_id = f"{pe}.{periodo_fmt}.{letra}"
                group_hours[grupo_id] = group_hours.get(grupo_id, 0) + horas

                rec = {
                    "grupo_id": grupo_id,
                    "pe": pe,
                    "periodo": periodo_fmt,
                    "periodo_num": periodo_num,
                    "letra": letra,
                    "asignatura": asig,
                    "asignatura_norm": normalize_person_name(asig),
                    "docente": doc,
                    "docente_norm": normalize_person_name(doc),
                    "horas": horas,
                    "contrato": contrato,
                    "es_tutoria": es_tutoria,
                    "grupo_acoplado_id": grupo_acoplado,
                }
                records.append(rec)
                if len(muestra) < 12:
                    muestra.append({
                        "grupo": grupo_id,
                        "asignatura": asig,
                        "docente": doc,
                        "horas": horas,
                        "contrato": contrato,
                        "tipo": "TUTORIA" if es_tutoria else tipo_raw,
                        "grupo_acoplado_id": grupo_acoplado,
                    })

        for gid, total_h in sorted(group_hours.items()):
            if total_h > 40:
                blocking.append(
                    f"El grupo '{gid}' suma {total_h} horas semanales en el archivo (límite máximo: 40 h)."
                )

    if errors:
        blocking.append(f"Hoja '{sheet_name}': {len(errors)} error(es) de validación por fila.")

    return SheetProcessResult(
        preview={
            "tipo_hoja": "encuentros",
            "hoja": sheet_name,
            "columnas_archivo": headers,
            "mapeo": mapping,
            "campos_requeridos": req_fields,
            "campos_opcionales": opt_fields,
            "filas_leidas": len(data_rows),
            "filas_validas": len(records),
            "errores": errors,
            "muestra": muestra,
        },
        records=records,
        blocking_errors=blocking,
    )


def _process_docentes_disp_sheet(
    sheet_name: str,
    raw_rows: list[list[Any]],
    user_mapping: dict[str, str | None] | None,
) -> SheetProcessResult:
    _, headers, data_rows = extract_headers_and_rows(raw_rows)
    mapping = propose_mapping("docentes_disponibilidad", headers, user_mapping)
    _, opt_fields = FIELD_REQUIREMENTS["docentes_disponibilidad"]
    req_fields = ["nombre"]

    errors: list[dict[str, Any]] = []
    blocking: list[str] = []

    has_name_col = bool(mapping.get("nombre") or mapping.get("nombre_completo"))
    if not has_name_col:
        blocking.append(
            f"Hoja '{sheet_name}': debes mapear 'nombre' o 'nombre_completo' para identificar al docente."
        )

    records: list[dict[str, Any]] = []
    muestra: list[dict[str, Any]] = []
    seen_docentes: dict[str, int] = {}

    if has_name_col:
        for row_num, row in data_rows:
            if mapping.get("nombre_completo"):
                full_name = clean_display_text(_cell_by_col(headers, row, mapping["nombre_completo"]))
            else:
                nom = clean_display_text(_cell_by_col(headers, row, mapping.get("nombre")))
                ape = clean_display_text(_cell_by_col(headers, row, mapping.get("apellidos")))
                full_name = clean_display_text(f"{nom} {ape}")

            if not full_name:
                errors.append({
                    "hoja": sheet_name,
                    "fila": row_num,
                    "campo": "NOMBRE",
                    "mensaje": "El nombre del docente es obligatorio.",
                })
                continue

            doc_norm = normalize_person_name(full_name)
            if doc_norm in seen_docentes:
                errors.append({
                    "hoja": sheet_name,
                    "fila": row_num,
                    "campo": "DOCENTE",
                    "mensaje": f"Docente duplicado en la hoja de disponibilidad (fila {seen_docentes[doc_norm]}): '{full_name}'.",
                })
                continue
            seen_docentes[doc_norm] = row_num

            correo = clean_display_text(_cell_by_col(headers, row, mapping.get("correo"))) or None
            comentarios = clean_display_text(_cell_by_col(headers, row, mapping.get("comentarios"))) or None
            color = clean_display_text(_cell_by_col(headers, row, mapping.get("color"))).upper() or None

            contrato = "PA"
            try:
                contrato = parse_contrato(_cell_by_col(headers, row, mapping.get("contrato")))
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "CONTRATO", "mensaje": str(exc)})
                continue

            slots: list[dict[str, Any]] = []
            row_ok = True
            total_slots = 0
            for day_key, dia_num, dia_label in DIAS_NOMBRES:
                col_name = mapping.get(day_key)
                cell_val = _cell_by_col(headers, row, col_name)
                try:
                    hours_set = parse_disponibilidad_celda(cell_val, dia_label)
                except ValueError as exc:
                    errors.append({
                        "hoja": sheet_name,
                        "fila": row_num,
                        "campo": f"DISPONIBILIDAD [{dia_label}]",
                        "mensaje": str(exc),
                    })
                    row_ok = False
                    break
                for hora in range(1, 9):
                    is_on = hora in hours_set
                    if is_on:
                        total_slots += 1
                    slots.append({"dia": dia_num, "hora": hora, "disponible": is_on})

            if not row_ok:
                continue

            rec = {
                "nombre": full_name,
                "nombre_norm": doc_norm,
                "contrato": contrato,
                "correo": correo,
                "color": color,
                "comentarios": comentarios,
                "slots": slots,
                "slots_disponibles": total_slots,
            }
            records.append(rec)
            if len(muestra) < 12:
                muestra.append({
                    "docente": full_name,
                    "correo": correo or "—",
                    "slots": f"{total_slots}/40",
                    "comentarios": (comentarios[:40] + "…") if comentarios and len(comentarios) > 40 else (comentarios or "—"),
                })

    if errors:
        blocking.append(f"Hoja '{sheet_name}': {len(errors)} error(es) de validación por fila.")

    return SheetProcessResult(
        preview={
            "tipo_hoja": "docentes_disponibilidad",
            "hoja": sheet_name,
            "columnas_archivo": headers,
            "mapeo": mapping,
            "campos_requeridos": req_fields,
            "campos_opcionales": opt_fields,
            "filas_leidas": len(data_rows),
            "filas_validas": len(records),
            "errores": errors,
            "muestra": muestra,
        },
        records=records,
        blocking_errors=blocking,
    )


def _process_grupos_sheet(
    sheet_name: str,
    raw_rows: list[list[Any]],
    user_mapping: dict[str, str | None] | None,
) -> SheetProcessResult:
    _, headers, data_rows = extract_headers_and_rows(raw_rows)
    mapping = propose_mapping("grupos", headers, user_mapping)
    req_fields, opt_fields = FIELD_REQUIREMENTS["grupos"]

    errors: list[dict[str, Any]] = []
    blocking: list[str] = []
    missing_cols = [f for f in req_fields if not mapping.get(f)]
    if missing_cols:
        blocking.append(f"Hoja '{sheet_name}': faltan columnas requeridas ({', '.join(missing_cols)}).")

    records: list[dict[str, Any]] = []
    muestra: list[dict[str, Any]] = []
    seen: set[str] = set()

    if not missing_cols:
        for row_num, row in data_rows:
            pe = clean_display_text(_cell_by_col(headers, row, mapping["pe"]))
            letra = clean_display_text(_cell_by_col(headers, row, mapping["grupo"])).upper()
            row_ok = True
            if not pe:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "PE", "mensaje": "PE es obligatorio."})
                row_ok = False
            try:
                per_fmt, _ = normalize_periodo(_cell_by_col(headers, row, mapping["periodo"]))
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "PERIODO", "mensaje": str(exc)})
                per_fmt = ""
                row_ok = False
            if not letra:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "GRUPO", "mensaje": "GRUPO/Letra es obligatorio."})
                row_ok = False

            if row_ok:
                gid = f"{pe}.{per_fmt}.{letra}"
                if gid in seen:
                    continue
                seen.add(gid)
                records.append({"id": gid, "programa": pe, "periodo": per_fmt, "letra": letra})
                if len(muestra) < 12:
                    muestra.append({"id": gid, "programa": pe, "periodo": per_fmt, "letra": letra})

    if errors:
        blocking.append(f"Hoja '{sheet_name}': {len(errors)} error(es) por fila.")

    return SheetProcessResult(
        preview={
            "tipo_hoja": "grupos",
            "hoja": sheet_name,
            "columnas_archivo": headers,
            "mapeo": mapping,
            "campos_requeridos": req_fields,
            "campos_opcionales": opt_fields,
            "filas_leidas": len(data_rows),
            "filas_validas": len(records),
            "errores": errors,
            "muestra": muestra,
        },
        records=records,
        blocking_errors=blocking,
    )


def _process_asignaturas_sheet(
    sheet_name: str,
    raw_rows: list[list[Any]],
    user_mapping: dict[str, str | None] | None,
) -> SheetProcessResult:
    _, headers, data_rows = extract_headers_and_rows(raw_rows)
    mapping = propose_mapping("asignaturas", headers, user_mapping)
    req_fields, opt_fields = FIELD_REQUIREMENTS["asignaturas"]

    errors: list[dict[str, Any]] = []
    blocking: list[str] = []
    missing_cols = [f for f in req_fields if not mapping.get(f)]
    if missing_cols:
        blocking.append(f"Hoja '{sheet_name}': faltan columnas requeridas ({', '.join(missing_cols)}).")

    records: list[dict[str, Any]] = []
    muestra: list[dict[str, Any]] = []
    seen: set[str] = set()

    if not missing_cols:
        for row_num, row in data_rows:
            nombre = clean_display_text(_cell_by_col(headers, row, mapping["nombre"]))
            if not nombre:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "NOMBRE", "mensaje": "El nombre de la asignatura es obligatorio."})
                continue
            try:
                periodos = parse_periodos_list(_cell_by_col(headers, row, mapping.get("periodos")))
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "PERIODOS", "mensaje": str(exc)})
                continue
            color = clean_display_text(_cell_by_col(headers, row, mapping.get("color"))).upper() or None
            norm = normalize_person_name(nombre)
            if norm in seen:
                continue
            seen.add(norm)
            records.append({"nombre": nombre, "nombre_norm": norm, "periodos": periodos or [1], "color": color})
            if len(muestra) < 12:
                muestra.append({"nombre": nombre, "periodos": ", ".join(f"{p:02d}" for p in (periodos or [1])), "color": color or "Auto"})

    if errors:
        blocking.append(f"Hoja '{sheet_name}': {len(errors)} error(es) por fila.")

    return SheetProcessResult(
        preview={
            "tipo_hoja": "asignaturas",
            "hoja": sheet_name,
            "columnas_archivo": headers,
            "mapeo": mapping,
            "campos_requeridos": req_fields,
            "campos_opcionales": opt_fields,
            "filas_leidas": len(data_rows),
            "filas_validas": len(records),
            "errores": errors,
            "muestra": muestra,
        },
        records=records,
        blocking_errors=blocking,
    )


def _process_docentes_sheet(
    sheet_name: str,
    raw_rows: list[list[Any]],
    user_mapping: dict[str, str | None] | None,
) -> SheetProcessResult:
    _, headers, data_rows = extract_headers_and_rows(raw_rows)
    mapping = propose_mapping("docentes", headers, user_mapping)
    req_fields, opt_fields = FIELD_REQUIREMENTS["docentes"]

    errors: list[dict[str, Any]] = []
    blocking: list[str] = []
    if not mapping.get("nombre"):
        blocking.append(f"Hoja '{sheet_name}': falta la columna requerida 'nombre'.")

    records: list[dict[str, Any]] = []
    muestra: list[dict[str, Any]] = []
    seen: set[str] = set()

    if mapping.get("nombre"):
        for row_num, row in data_rows:
            nom = clean_display_text(_cell_by_col(headers, row, mapping["nombre"]))
            ape = clean_display_text(_cell_by_col(headers, row, mapping.get("apellidos")))
            full_name = clean_display_text(f"{nom} {ape}") if ape else nom
            if not full_name:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "NOMBRE", "mensaje": "Nombre obligatorio."})
                continue
            try:
                contrato = parse_contrato(_cell_by_col(headers, row, mapping.get("contrato")))
            except ValueError as exc:
                errors.append({"hoja": sheet_name, "fila": row_num, "campo": "CONTRATO", "mensaje": str(exc)})
                continue
            correo = clean_display_text(_cell_by_col(headers, row, mapping.get("correo"))) or None
            color = clean_display_text(_cell_by_col(headers, row, mapping.get("color"))).upper() or None
            comentarios = clean_display_text(_cell_by_col(headers, row, mapping.get("comentarios"))) or None
            norm = normalize_person_name(full_name)
            if norm in seen:
                continue
            seen.add(norm)
            records.append({
                "nombre": full_name,
                "nombre_norm": norm,
                "contrato": contrato,
                "correo": correo,
                "color": color,
                "comentarios": comentarios,
            })
            if len(muestra) < 12:
                muestra.append({"nombre": full_name, "contrato": contrato, "correo": correo or "—"})

    if errors:
        blocking.append(f"Hoja '{sheet_name}': {len(errors)} error(es) por fila.")

    return SheetProcessResult(
        preview={
            "tipo_hoja": "docentes",
            "hoja": sheet_name,
            "columnas_archivo": headers,
            "mapeo": mapping,
            "campos_requeridos": req_fields,
            "campos_opcionales": opt_fields,
            "filas_leidas": len(data_rows),
            "filas_validas": len(records),
            "errores": errors,
            "muestra": muestra,
        },
        records=records,
        blocking_errors=blocking,
    )


# ---------- Inspección principal ----------


def inspect_file(payload: dict[str, Any]) -> dict[str, Any]:
    ruta = clean_display_text(payload.get("ruta"))
    tipo = clean_display_text(payload.get("tipo")) or "completo"
    lector_forzado = payload.get("lector_forzado")
    user_mapeos: dict[str, dict[str, str | None]] = payload.get("mapeos") or {}

    if not ruta or not os.path.isfile(ruta):
        return _error_preview(ruta, "desconocido", f"No se encontró el archivo: {ruta}")

    ext = os.path.splitext(ruta)[1].lower()
    if ext == ".xls":
        return _error_preview(
            ruta,
            "xls",
            "El archivo tiene formato antiguo (.xls). Ábrelo en Excel o LibreOffice y guárdalo como .xlsx o .csv antes de importarlo.",
        )

    codificacion: str | None = None
    separador: str | None = None
    if ext == ".xlsx":
        formato = "xlsx"
        try:
            sheets = read_xlsx_sheets(ruta, lector_forzado=lector_forzado)
        except Exception as exc:
            return _error_preview(ruta, formato, f"No se pudo leer el archivo .xlsx: {exc}")
    elif ext == ".csv":
        formato = "csv"
        try:
            sheets, codificacion, separador = read_csv_sheet(ruta)
        except Exception as exc:
            return _error_preview(ruta, formato, f"No se pudo leer el archivo .csv: {exc}")
    else:
        return _error_preview(
            ruta,
            ext.lstrip(".") or "desconocido",
            f"Extensión no soportada '{ext}'. Usa archivos .xlsx o .csv.",
        )

    sheet_names = list(sheets.keys())
    if not sheet_names:
        return _error_preview(ruta, formato, "El archivo no contiene hojas con datos.")

    hojas_preview: list[dict[str, Any]] = []
    blocking: list[str] = []
    warnings: list[str] = []

    grupos_out: list[dict[str, Any]] = []
    asignaturas_out: list[dict[str, Any]] = []
    docentes_out: list[dict[str, Any]] = []
    encuentros_out: list[dict[str, Any]] = []
    docentes_sin_disp: list[str] = []

    if tipo == "completo":
        # Detectar hoja de encuentros y hoja de disponibilidad (si existe)
        enc_sheet = payload.get("hoja_encuentros")
        disp_sheet = payload.get("hoja_disponibilidad")

        if not enc_sheet or enc_sheet not in sheets:
            if "GRUPO_ASIG" in sheets:
                enc_sheet = "GRUPO_ASIG"
            else:
                scored = []
                for name in sheet_names:
                    _, hdrs, _ = extract_headers_and_rows(sheets[name])
                    scored.append((_score_sheet_for_encuentros(hdrs), name))
                scored.sort(reverse=True)
                enc_sheet = scored[0][1] if scored and scored[0][0] >= 3 else None

        if not disp_sheet or disp_sheet not in sheets:
            for candidate in ("Copia de Respuestas de formular", "Disponibilidad", "DOCENTES"):
                if candidate in sheets and candidate != enc_sheet:
                    disp_sheet = candidate
                    break
            if not disp_sheet:
                scored_d = []
                for name in sheet_names:
                    if name == enc_sheet:
                        continue
                    _, hdrs, _ = extract_headers_and_rows(sheets[name])
                    scored_d.append((_score_sheet_for_disponibilidad(hdrs), name))
                scored_d.sort(reverse=True)
                if scored_d and scored_d[0][0] >= 4:
                    disp_sheet = scored_d[0][1]

        if not enc_sheet:
            blocking.append(
                "No se detectó una hoja de encuentros (ej. GRUPO_ASIG) en el archivo. Selecciona la hoja o importa por tipo individual."
            )
        else:
            enc_res = _process_encuentros_sheet(
                enc_sheet, sheets[enc_sheet], user_mapeos.get(enc_sheet)
            )
            hojas_preview.append(enc_res.preview)
            blocking.extend(enc_res.blocking_errors)
            encuentros_out = enc_res.records

        disp_by_norm: dict[str, dict[str, Any]] = {}
        if disp_sheet and disp_sheet in sheets:
            disp_res = _process_docentes_disp_sheet(
                disp_sheet, sheets[disp_sheet], user_mapeos.get(disp_sheet)
            )
            hojas_preview.append(disp_res.preview)
            blocking.extend(disp_res.blocking_errors)
            for d in disp_res.records:
                disp_by_norm[d["nombre_norm"]] = d
        else:
            warnings.append(
                "No se detectó hoja de disponibilidad docente en este archivo; los docentes nuevos se marcarán como pendientes de disponibilidad."
            )

        # Derivar catálogos desde encuentros + disponibilidad
        grp_map: dict[str, dict[str, Any]] = {}
        asig_map: dict[str, dict[str, Any]] = {}
        doc_map: dict[str, dict[str, Any]] = dict(disp_by_norm)

        for e in encuentros_out:
            gid = e["grupo_id"]
            if gid not in grp_map:
                grp_map[gid] = {
                    "id": gid,
                    "programa": e["pe"],
                    "periodo": e["periodo"],
                    "letra": e["letra"],
                }

            anorm = e["asignatura_norm"]
            if anorm not in asig_map:
                asig_map[anorm] = {
                    "nombre": e["asignatura"],
                    "nombre_norm": anorm,
                    "periodos": [e["periodo_num"]],
                    "color": None,
                }
            elif e["periodo_num"] not in asig_map[anorm]["periodos"]:
                asig_map[anorm]["periodos"].append(e["periodo_num"])
                asig_map[anorm]["periodos"].sort()

            dnorm = e["docente_norm"]
            if dnorm in doc_map:
                # Si la hoja de encuentros especifica contrato, úsalo como referencia si no estaba fijado
                if e["contrato"] == "PTC":
                    doc_map[dnorm]["contrato"] = "PTC"
            else:
                docentes_sin_disp.append(e["docente"])
                doc_map[dnorm] = {
                    "nombre": e["docente"],
                    "nombre_norm": dnorm,
                    "contrato": e["contrato"],
                    "correo": None,
                    "color": None,
                    "comentarios": None,
                    "slots": None,
                    "slots_disponibles": 0,
                }

        if docentes_sin_disp:
            docentes_sin_disp = sorted(set(docentes_sin_disp))
            warnings.append(
                f"{len(docentes_sin_disp)} docente(s) de encuentros no aparecen en la carga de disponibilidad y quedarán pendientes (0/40 slots, sin inventar disponibilidad): {', '.join(docentes_sin_disp)}."
            )

        grupos_out = sorted(grp_map.values(), key=lambda x: x["id"])
        asignaturas_out = sorted(asig_map.values(), key=lambda x: x["nombre"])
        docentes_out = sorted(doc_map.values(), key=lambda x: x["nombre"])
    else:
        target_sheet = payload.get("hoja")
        if not target_sheet or target_sheet not in sheets:
            if tipo == "encuentros" and "GRUPO_ASIG" in sheets:
                target_sheet = "GRUPO_ASIG"
            elif tipo == "docentes_disponibilidad" and "Copia de Respuestas de formular" in sheets:
                target_sheet = "Copia de Respuestas de formular"
            else:
                target_sheet = sheet_names[0]

        processor_map = {
            "encuentros": _process_encuentros_sheet,
            "docentes_disponibilidad": _process_docentes_disp_sheet,
            "grupos": _process_grupos_sheet,
            "asignaturas": _process_asignaturas_sheet,
            "docentes": _process_docentes_sheet,
        }
        proc = processor_map.get(tipo)
        if proc is None:
            return _error_preview(ruta, formato, f"Tipo de importación desconocido: '{tipo}'.")

        res = proc(target_sheet, sheets[target_sheet], user_mapeos.get(target_sheet))
        hojas_preview.append(res.preview)
        blocking.extend(res.blocking_errors)

        if tipo == "encuentros":
            encuentros_out = res.records
            grp_map = {}
            asig_map = {}
            doc_map = {}
            for e in encuentros_out:
                grp_map.setdefault(
                    e["grupo_id"],
                    {"id": e["grupo_id"], "programa": e["pe"], "periodo": e["periodo"], "letra": e["letra"]},
                )
                if e["asignatura_norm"] not in asig_map:
                    asig_map[e["asignatura_norm"]] = {
                        "nombre": e["asignatura"],
                        "nombre_norm": e["asignatura_norm"],
                        "periodos": [e["periodo_num"]],
                        "color": None,
                    }
                elif e["periodo_num"] not in asig_map[e["asignatura_norm"]]["periodos"]:
                    asig_map[e["asignatura_norm"]]["periodos"].append(e["periodo_num"])
                doc_map.setdefault(
                    e["docente_norm"],
                    {
                        "nombre": e["docente"],
                        "nombre_norm": e["docente_norm"],
                        "contrato": e["contrato"],
                        "correo": None,
                        "color": None,
                        "comentarios": None,
                        "slots": None,
                        "slots_disponibles": 0,
                    },
                )
            grupos_out = list(grp_map.values())
            asignaturas_out = list(asig_map.values())
            docentes_out = list(doc_map.values())
            docentes_sin_disp = sorted(d["nombre"] for d in docentes_out)
        elif tipo in ("docentes_disponibilidad", "docentes"):
            docentes_out = res.records
        elif tipo == "grupos":
            grupos_out = res.records
        elif tipo == "asignaturas":
            asignaturas_out = res.records

    has_blocking = len(blocking) > 0
    return {
        "ok": not has_blocking,
        "ruta": ruta,
        "formato": formato,
        "codificacion": codificacion,
        "separador": separador,
        "hojas_disponibles": sheet_names,
        "hojas_preview": hojas_preview,
        "resumen_entidades": {
            "grupos": len(grupos_out),
            "asignaturas": len(asignaturas_out),
            "docentes": len(docentes_out),
            "encuentros": len(encuentros_out),
            "docentes_sin_disponibilidad": docentes_sin_disp,
        },
        "errores_bloqueantes": blocking,
        "advertencias": warnings,
        "tiene_errores_bloqueantes": has_blocking,
        "registros": {
            "grupos": grupos_out,
            "asignaturas": asignaturas_out,
            "docentes": docentes_out,
            "encuentros": encuentros_out,
        },
    }


def _error_preview(ruta: str, formato: str, mensaje: str) -> dict[str, Any]:
    return {
        "ok": False,
        "ruta": ruta,
        "formato": formato,
        "codificacion": None,
        "separador": None,
        "hojas_disponibles": [],
        "hojas_preview": [],
        "resumen_entidades": {
            "grupos": 0,
            "asignaturas": 0,
            "docentes": 0,
            "encuentros": 0,
            "docentes_sin_disponibilidad": [],
        },
        "errores_bloqueantes": [mensaje],
        "advertencias": [],
        "tiene_errores_bloqueantes": True,
        "registros": {
            "grupos": [],
            "asignaturas": [],
            "docentes": [],
            "encuentros": [],
        },
    }


# ---------- Generación local de plantillas ----------


TEMPLATE_SHEETS: dict[str, list[tuple[str, list[str], list[list[Any]]]]] = {
    "completo": [
        (
            "GRUPO_ASIG",
            ["PE", "PERIODO", "GRUPO", "ASIGNATURA", "NOMBRE COMPLETO", "# HS", "DOCENTE.CONTRATO", "TIPO", "GRUPO_ACOPLADO"],
            [["IT2iD", "01", "A", "Fundamentos Matemáticos", "María del Carmen Mijangos Córdova", 7, "PTC", "", ""]],
        ),
        (
            "Copia de Respuestas de formular",
            [
                "Apellidos",
                "Nombre",
                "Correo",
                "DISPONIBILIDAD [Lunes]",
                "DISPONIBILIDAD [Martes]",
                "DISPONIBILIDAD [Miércoles]",
                "DISPONIBILIDAD [Jueves]",
                "DISPONIBILIDAD [Viernes]",
                "HD",
                "HA",
                "Holgura",
                "Comentarios",
            ],
            [
                [
                    "Mijangos Córdova",
                    "María del Carmen",
                    "mmijangos@uni.edu",
                    "08 - 09, 09 - 10, 10 - 11",
                    "08 - 09, 09 - 10",
                    "08 - 09, 09 - 10",
                    "10 - 11, 11 - 12",
                    "",
                    9,
                    7,
                    2,
                    "Comentario informativo (no entra al solver)",
                ]
            ],
        ),
    ],
    "encuentros": [
        (
            "GRUPO_ASIG",
            ["PE", "PERIODO", "GRUPO", "ASIGNATURA", "NOMBRE COMPLETO", "# HS", "DOCENTE.CONTRATO", "TIPO", "GRUPO_ACOPLADO"],
            [["IT2iD", "01", "A", "Fundamentos Matemáticos", "María del Carmen Mijangos Córdova", 7, "PTC", "", ""]],
        )
    ],
    "docentes_disponibilidad": [
        (
            "Copia de Respuestas de formular",
            [
                "Apellidos",
                "Nombre",
                "Correo",
                "DISPONIBILIDAD [Lunes]",
                "DISPONIBILIDAD [Martes]",
                "DISPONIBILIDAD [Miércoles]",
                "DISPONIBILIDAD [Jueves]",
                "DISPONIBILIDAD [Viernes]",
                "HD",
                "HA",
                "Holgura",
                "Comentarios",
            ],
            [
                [
                    "Mijangos Córdova",
                    "María del Carmen",
                    "mmijangos@uni.edu",
                    "08 - 09, 09 - 10",
                    "08 - 09, 09 - 10",
                    "",
                    "10 - 11, 11 - 12",
                    "",
                    6,
                    0,
                    6,
                    "Solo informativo",
                ]
            ],
        )
    ],
    "grupos": [("Grupos", ["PE", "PERIODO", "GRUPO"], [["IT2iD", "01", "A"]])],
    "asignaturas": [
        ("Asignaturas", ["NOMBRE", "PERIODOS", "COLOR"], [["Fundamentos Matemáticos", "01", "#DBEAFE"]])
    ],
    "docentes": [
        (
            "Docentes",
            ["NOMBRE", "CONTRATO", "CORREO", "COLOR", "COMENTARIOS"],
            [["María del Carmen Mijangos Córdova", "PTC", "mmijangos@uni.edu", "#DBEAFE", "Informativo"]],
        )
    ],
}


def _xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def _col_index_to_letters(idx: int) -> str:
    res = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _write_xlsx_stdlib(path: str, sheets: list[tuple[str, list[str], list[list[Any]]]]) -> None:
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        content_types = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
            '<Default Extension="xml" ContentType="application/xml"/>',
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        ]
        wb_sheets = []
        wb_rels = []
        for idx, (sheet_name, headers, sample_rows) in enumerate(sheets, start=1):
            content_types.append(
                f'<Override PartName="/xl/worksheets/sheet{idx}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            )
            wb_sheets.append(
                f'<sheet name="{_xml_escape(sheet_name[:31])}" sheetId="{idx}" r:id="rId{idx}"/>'
            )
            wb_rels.append(
                f'<Relationship Id="rId{idx}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{idx}.xml"/>'
            )

            all_rows = [headers] + sample_rows
            row_xml = []
            for r_i, row in enumerate(all_rows, start=1):
                cells_xml = []
                for c_i, val in enumerate(row):
                    ref = f"{_col_index_to_letters(c_i)}{r_i}"
                    if isinstance(val, (int, float)) and not isinstance(val, bool):
                        cells_xml.append(f'<c r="{ref}"><v>{val}</v></c>')
                    else:
                        cells_xml.append(
                            f'<c r="{ref}" t="inlineStr"><is><t>{_xml_escape(str(val))}</t></is></c>'
                        )
                row_xml.append(f'<row r="{r_i}">{"".join(cells_xml)}</row>')

            ws_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                f'<sheetData>{"".join(row_xml)}</sheetData>'
                "</worksheet>"
            )
            zf.writestr(f"xl/worksheets/sheet{idx}.xml", ws_xml.encode("utf-8"))

        content_types.append("</Types>")
        zf.writestr("[Content_Types].xml", "".join(content_types).encode("utf-8"))
        zf.writestr(
            "_rels/.rels",
            (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                "</Relationships>"
            ).encode("utf-8"),
        )
        zf.writestr(
            "xl/workbook.xml",
            (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                f'<sheets>{"".join(wb_sheets)}</sheets>'
                "</workbook>"
            ).encode("utf-8"),
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                f'{"".join(wb_rels)}'
                "</Relationships>"
            ).encode("utf-8"),
        )


def write_template(payload: dict[str, Any]) -> dict[str, Any]:
    tipo = clean_display_text(payload.get("tipo")) or "encuentros"
    formato = clean_display_text(payload.get("formato")).lower() or "xlsx"
    destino = clean_display_text(payload.get("ruta_destino"))

    if tipo not in TEMPLATE_SHEETS:
        return {"ok": False, "error": f"Tipo de plantilla desconocido: '{tipo}'."}
    if not destino:
        return {"ok": False, "error": "Ruta de destino obligatoria."}

    sheets = TEMPLATE_SHEETS[tipo]
    os.makedirs(os.path.dirname(os.path.abspath(destino)), exist_ok=True)

    if formato == "csv":
        _, headers, sample_rows = sheets[0]
        with open(destino, "w", encoding="utf-8-sig", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(headers)
            writer.writerows(sample_rows)
        return {"ok": True, "ruta": destino, "formato": "csv"}

    if formato == "xlsx":
        if openpyxl is not None:
            wb = openpyxl.Workbook()
            first = True
            for sheet_name, headers, sample_rows in sheets:
                ws = wb.active if first else wb.create_sheet()
                first = False
                ws.title = sheet_name[:31]
                ws.append(headers)
                for row in sample_rows:
                    ws.append(row)
            wb.save(destino)
        else:
            _write_xlsx_stdlib(destino, sheets)
        return {"ok": True, "ruta": destino, "formato": "xlsx"}

    return {"ok": False, "error": f"Formato de plantilla inválido '{formato}'. Usa xlsx o csv."}


def main() -> int:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconf = getattr(stream, "reconfigure", None)
        if callable(reconf):
            reconf(encoding="utf-8")
    try:
        raw_stdin = sys.stdin.read()
        payload = json.loads(raw_stdin) if raw_stdin.strip() else {}
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"JSON inválido en stdin: {exc}"}, ensure_ascii=False))
        return 1

    accion = clean_display_text(payload.get("accion")) or "inspect"
    if accion == "inspect":
        result = inspect_file(payload)
    elif accion == "template":
        result = write_template(payload)
    else:
        result = {"ok": False, "error": f"Acción desconocida: '{accion}'."}

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
