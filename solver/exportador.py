"""Exportador local de horarios y catálogos a PDF, .xlsx y .csv.

Responsabilidad única:
  - Recibir desde stdin el payload JSON construido por Tauri/Rust.
  - Generar archivos .pdf (matriz 5x8 paisaje por página), .xlsx (una hoja por
    entidad o libro completo cerrado GRUPO_ASIG + disponibilidad) y .csv (UTF-8 BOM).
  - Nunca accede a SQLite ni contiene UI ni red.

Protocolo CLI (stdin JSON -> stdout JSON):
  Entrada:
    {
      "ruta": "...",
      "formato": "pdf" | "xlsx" | "csv",
      "agrupacion": "grupo" | "docente" | "asignatura" | "encuentros",
      "version_nombre"?: str,
      "version_creada_en"?: str,
      "matrices"?: [ ... ],
      "encuentros"?: [ ... ],
      "docentes_disponibilidad"?: [ ... ]
    }
  Salida:
    {
      "ok": true,
      "ruta": "...",
      "formato": "...",
      "agrupacion": "...",
      "paginas_o_hojas": int,
      "total_celdas": int,
      "mensaje": str
    }
"""

from __future__ import annotations

import csv
import json
import os
import re
import sys
import textwrap
from typing import Any

try:
    import openpyxl  # type: ignore
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side  # type: ignore
except ImportError:  # pragma: no cover - respaldo stdlib
    openpyxl = None

try:
    from importador import _write_xlsx_stdlib  # type: ignore
except ImportError:  # pragma: no cover
    from solver.importador import _write_xlsx_stdlib  # type: ignore


DIAS = [
    (1, "Lunes"),
    (2, "Martes"),
    (3, "Miércoles"),
    (4, "Jueves"),
    (5, "Viernes"),
]

BLOQUES = [
    (1, "08:00 - 09:00"),
    (2, "09:00 - 10:00"),
    (3, "10:00 - 11:00"),
    (4, "11:00 - 12:00"),
    (5, "12:00 - 13:00"),
    (6, "13:00 - 14:00"),
    (7, "14:00 - 15:00"),
    (8, "15:00 - 16:00"),
]

ENCUENTROS_HEADERS = [
    "PE",
    "PERIODO",
    "GRUPO",
    "ASIGNATURA",
    "NOMBRE COMPLETO",
    "# HS",
    "DOCENTE.CONTRATO",
]

DISPONIBILIDAD_HEADERS = [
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
]


def _ensure_parent_dir(path: str) -> None:
    parent = os.path.dirname(os.path.abspath(path))
    if parent:
        os.makedirs(parent, exist_ok=True)


def _hex_to_rgb_unit(hex_color: str | None) -> tuple[float, float, float]:
    raw = (hex_color or "").strip().lstrip("#")
    if len(raw) == 6:
        try:
            r = int(raw[0:2], 16) / 255.0
            g = int(raw[2:4], 16) / 255.0
            b = int(raw[4:6], 16) / 255.0
            # Suaviza colores muy saturados para que el texto oscuro sea legible
            return (0.28 + 0.72 * r, 0.28 + 0.72 * g, 0.28 + 0.72 * b)
        except ValueError:
            pass
    return (0.89, 0.94, 0.99)


def _hex_to_xlsx_argb(hex_color: str | None) -> str:
    r, g, b = _hex_to_rgb_unit(hex_color)
    return f"FF{int(r * 255):02X}{int(g * 255):02X}{int(b * 255):02X}"


def _format_cell_lines(entries: list[dict[str, Any]], agrupacion: str) -> list[tuple[str, bool]]:
    """Convierte las asignaciones de un slot (día, bloque) en líneas [(texto, negrita)]."""
    lines: list[tuple[str, bool]] = []
    for idx, cell in enumerate(entries):
        if idx > 0:
            lines.append(("──────────", False))
        asig = str(cell.get("asignatura", "")).strip()
        docente = str(cell.get("docente", "")).strip()
        grupo = str(cell.get("grupo", "")).strip()
        fija = bool(cell.get("fija", False))

        if agrupacion == "docente":
            primary = asig
            secondary = f"{grupo}{' · Fija' if fija else ''}"
        elif agrupacion == "asignatura":
            primary = grupo
            secondary = f"{docente}{' · Fija' if fija else ''}"
        else:
            primary = asig
            secondary = f"{docente}{' · Fija' if fija else ''}"

        if primary:
            lines.append((primary, True))
        if secondary:
            lines.append((secondary, False))
    return lines


def _format_cell_text(entries: list[dict[str, Any]], agrupacion: str, single_line: bool = False) -> str:
    parts: list[str] = []
    for cell in entries:
        asig = str(cell.get("asignatura", "")).strip()
        docente = str(cell.get("docente", "")).strip()
        grupo = str(cell.get("grupo", "")).strip()
        tag = " [Fija]" if cell.get("fija") else ""

        if agrupacion == "docente":
            head, tail = asig, f"{grupo}{tag}"
        elif agrupacion == "asignatura":
            head, tail = grupo, f"{docente}{tag}"
        else:
            head, tail = asig, f"{docente}{tag}"

        if single_line:
            parts.append(f"{head} ({tail})" if tail else head)
        else:
            parts.append(f"{head}\n{tail}" if tail else head)
    return " | ".join(parts) if single_line else "\n---\n".join(parts)


def _split_nombre_apellidos(nombre_completo: str) -> tuple[str, str]:
    clean = " ".join(nombre_completo.strip().split())
    if not clean:
        return "", ""
    parts = clean.split(" ", 1)
    if len(parts) == 1:
        return "", parts[0]
    return parts[1], parts[0]


def _group_cells_by_slot(celdas: list[dict[str, Any]]) -> dict[tuple[int, int], list[dict[str, Any]]]:
    grouped: dict[tuple[int, int], list[dict[str, Any]]] = {}
    for cell in celdas:
        key = (int(cell.get("dia", 0)), int(cell.get("bloque", 0)))
        grouped.setdefault(key, []).append(cell)
    return grouped


def _safe_sheet_name(raw: str, used: set[str]) -> str:
    cleaned = re.sub(r"[\[\]:*?/\\]", " ", raw).strip() or "Hoja"
    base = cleaned[:31]
    candidate = base
    counter = 2
    while candidate in used:
        suffix = f"_{counter}"
        candidate = f"{base[: 31 - len(suffix)]}{suffix}"
        counter += 1
    used.add(candidate)
    return candidate


# ---------------------------------------------------------------------------
# Generador PDF 1.4 puro en Python (WinAnsi para acentos españoles, sin red)
# ---------------------------------------------------------------------------

def _pdf_escape(text: str) -> bytes:
    encoded = text.encode("cp1252", errors="replace")
    out = bytearray()
    for byte in encoded:
        if byte in (40, 41, 92):  # (, ), \
            out.append(92)
            out.append(byte)
        elif 32 <= byte <= 126 or byte >= 128:
            out.append(byte)
        else:
            out.append(32)
    return bytes(out)


def _pdf_text(buf: list[bytes], x: float, y: float, text: str, font: str = "F1", size: float = 9.0, rgb: tuple[float, float, float] = (0.06, 0.09, 0.16)) -> None:
    r, g, b = rgb
    esc = _pdf_escape(text)
    buf.append(f"BT /{font} {size:.2f} Tf {r:.3f} {g:.3f} {b:.3f} rg 1 0 0 1 {x:.2f} {y:.2f} Tm (".encode("ascii") + esc + b") Tj ET\n")


def _pdf_rect(buf: list[bytes], x: float, y: float, w: float, h: float, fill_rgb: tuple[float, float, float] | None = None, stroke_rgb: tuple[float, float, float] | None = (0.80, 0.84, 0.90), line_width: float = 0.6) -> None:
    cmd = [f"{line_width:.2f} w "]
    if fill_rgb is not None:
        cmd.append(f"{fill_rgb[0]:.3f} {fill_rgb[1]:.3f} {fill_rgb[2]:.3f} rg ")
    if stroke_rgb is not None:
        cmd.append(f"{stroke_rgb[0]:.3f} {stroke_rgb[1]:.3f} {stroke_rgb[2]:.3f} RG ")
    op = "B" if (fill_rgb is not None and stroke_rgb is not None) else ("f" if fill_rgb is not None else "S")
    cmd.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re {op}\n")
    buf.append("".join(cmd).encode("ascii"))


def _render_matrix_pdf_page(
    matrix: dict[str, Any],
    agrupacion: str,
    version_nombre: str,
    page_idx: int,
    total_pages: int,
) -> bytes:
    # US Letter paisaje: 792 x 612 pt
    page_w, page_h = 792.0, 612.0
    margin_x = 34.0
    hour_col_w = 84.0
    day_col_w = (page_w - 2 * margin_x - hour_col_w) / 5.0  # 128 pt
    header_row_h = 22.0
    row_h = 56.0
    grid_top = 528.0

    buf: list[bytes] = []

    # Encabezado superior
    _pdf_rect(buf, margin_x, 544.0, page_w - 2 * margin_x, 42.0, fill_rgb=(0.96, 0.97, 0.99), stroke_rgb=(0.85, 0.88, 0.93), line_width=0.8)
    _pdf_text(buf, margin_x + 12.0, 568.0, str(matrix.get("titulo", "Horario")), font="F2", size=14.0, rgb=(0.06, 0.09, 0.17))
    subtitulo = str(matrix.get("subtitulo", ""))
    if subtitulo:
        _pdf_text(buf, margin_x + 12.0, 552.0, subtitulo[:105], font="F1", size=8.5, rgb=(0.30, 0.36, 0.46))

    meta_right = f"Versión: {version_nombre or 'Actual'}"
    _pdf_text(buf, page_w - margin_x - 210.0, 569.0, meta_right[:45], font="F2", size=8.5, rgb=(0.15, 0.25, 0.45))
    etiqueta_agr = {
        "grupo": "Vista por grupo",
        "docente": "Vista por docente",
        "asignatura": "Vista por asignatura",
    }.get(agrupacion, "Horario")
    total_h = int(matrix.get("total_horas", len(matrix.get("celdas", []))))
    _pdf_text(buf, page_w - margin_x - 210.0, 553.0, f"{etiqueta_agr} · {total_h} h semanales", font="F1", size=8.5, rgb=(0.35, 0.40, 0.50))

    # Encabezados de la tabla
    _pdf_rect(buf, margin_x, grid_top - header_row_h, hour_col_w, header_row_h, fill_rgb=(0.12, 0.16, 0.25), stroke_rgb=(0.12, 0.16, 0.25))
    _pdf_text(buf, margin_x + 10.0, grid_top - 15.0, "Hora", font="F2", size=9.0, rgb=(1.0, 1.0, 1.0))

    for dia_idx, (_, dia_nombre) in enumerate(DIAS):
        x = margin_x + hour_col_w + dia_idx * day_col_w
        _pdf_rect(buf, x, grid_top - header_row_h, day_col_w, header_row_h, fill_rgb=(0.12, 0.16, 0.25), stroke_rgb=(0.20, 0.26, 0.36))
        _pdf_text(buf, x + 10.0, grid_top - 15.0, dia_nombre, font="F2", size=9.0, rgb=(1.0, 1.0, 1.0))

    slots = _group_cells_by_slot(matrix.get("celdas", []))

    for row_idx, (bloque_num, bloque_label) in enumerate(BLOQUES):
        y_top = grid_top - header_row_h - row_idx * row_h
        y_bottom = y_top - row_h

        # Columna Hora
        _pdf_rect(buf, margin_x, y_bottom, hour_col_w, row_h, fill_rgb=(0.97, 0.98, 0.99), stroke_rgb=(0.82, 0.86, 0.91))
        _pdf_text(buf, margin_x + 8.0, y_top - 31.0, bloque_label, font="F2", size=8.2, rgb=(0.20, 0.25, 0.35))

        for dia_idx, (dia_num, _) in enumerate(DIAS):
            x = margin_x + hour_col_w + dia_idx * day_col_w
            entries = slots.get((dia_num, bloque_num), [])
            if not entries:
                _pdf_rect(buf, x, y_bottom, day_col_w, row_h, fill_rgb=(1.0, 1.0, 1.0), stroke_rgb=(0.86, 0.89, 0.93))
                continue

            fill_rgb = _hex_to_rgb_unit(entries[0].get("color"))
            has_pin = any(bool(e.get("fija")) for e in entries)
            stroke = (0.18, 0.35, 0.65) if has_pin else (0.76, 0.81, 0.88)
            _pdf_rect(buf, x, y_bottom, day_col_w, row_h, fill_rgb=fill_rgb, stroke_rgb=stroke, line_width=1.1 if has_pin else 0.6)

            lines = _format_cell_lines(entries, agrupacion)
            wrapped: list[tuple[str, bool]] = []
            max_chars = 24
            for text_line, is_bold in lines:
                chunks = textwrap.wrap(text_line, width=max_chars) or [text_line]
                for chunk in chunks[:2]:
                    wrapped.append((chunk, is_bold))

            y_cursor = y_top - 11.5
            for line_text, is_bold in wrapped[:5]:
                if y_cursor < y_bottom + 5.0:
                    break
                _pdf_text(
                    buf,
                    x + 5.0,
                    y_cursor,
                    line_text,
                    font="F2" if is_bold else "F1",
                    size=7.4 if is_bold else 6.8,
                    rgb=(0.07, 0.10, 0.18) if is_bold else (0.24, 0.30, 0.40),
                )
                y_cursor -= 9.5

    # Pie de página
    _pdf_text(
        buf,
        margin_x,
        34.0,
        f"FIA · Sistema de Horarios Offline   |   Página {page_idx} de {total_pages}",
        font="F1",
        size=8.0,
        rgb=(0.40, 0.45, 0.55),
    )
    return b"".join(buf)


def _render_encuentros_pdf_pages(encuentros: list[dict[str, Any]], version_nombre: str) -> list[bytes]:
    page_w, page_h = 792.0, 612.0
    margin_x = 34.0
    col_widths = [54.0, 50.0, 48.0, 225.0, 215.0, 44.0, 88.0]  # suma = 724
    headers = ENCUENTROS_HEADERS
    rows_per_page = 22
    chunks = [encuentros[i : i + rows_per_page] for i in range(0, max(1, len(encuentros)), rows_per_page)]
    pages: list[bytes] = []
    total_pages = len(chunks)

    for page_idx, chunk in enumerate(chunks, start=1):
        buf: list[bytes] = []
        _pdf_rect(buf, margin_x, 544.0, page_w - 2 * margin_x, 42.0, fill_rgb=(0.96, 0.97, 0.99), stroke_rgb=(0.85, 0.88, 0.93))
        _pdf_text(buf, margin_x + 12.0, 568.0, "Catálogo de Encuentros (GRUPO_ASIG)", font="F2", size=14.0)
        _pdf_text(buf, margin_x + 12.0, 552.0, f"{len(encuentros)} encuentros registrados · {version_nombre or 'Catálogo actual'}", font="F1", size=8.5, rgb=(0.30, 0.36, 0.46))

        y = 506.0
        x = margin_x
        for w, h_txt in zip(col_widths, headers):
            _pdf_rect(buf, x, y, w, 22.0, fill_rgb=(0.12, 0.16, 0.25), stroke_rgb=(0.20, 0.26, 0.36))
            _pdf_text(buf, x + 5.0, y + 7.0, h_txt[:22], font="F2", size=7.8, rgb=(1.0, 1.0, 1.0))
            x += w

        for r_idx, enc in enumerate(chunk):
            y -= 20.0
            x = margin_x
            fill = (1.0, 1.0, 1.0) if r_idx % 2 == 0 else (0.97, 0.98, 0.99)
            vals = [
                str(enc.get("pe", "")),
                str(enc.get("periodo", "")),
                str(enc.get("grupo_letra", "")),
                str(enc.get("asignatura", "")),
                str(enc.get("docente", "")),
                str(enc.get("horas_semanales", "")),
                str(enc.get("contrato", "")),
            ]
            for w, val in zip(col_widths, vals):
                _pdf_rect(buf, x, y, w, 20.0, fill_rgb=fill, stroke_rgb=(0.86, 0.89, 0.93))
                max_len = max(4, int(w / 5.0))
                _pdf_text(buf, x + 5.0, y + 6.5, val[:max_len], font="F1", size=7.5)
                x += w

        _pdf_text(buf, margin_x, 34.0, f"FIA · Catálogo de Encuentros   |   Página {page_idx} de {total_pages}", font="F1", size=8.0, rgb=(0.40, 0.45, 0.55))
        pages.append(b"".join(buf))
    return pages


def _build_pdf_document(page_streams: list[bytes]) -> bytes:
    """Construye un documento PDF 1.4 válido con fuentes Type1 Helvetica + WinAnsiEncoding."""
    # Objetos:
    # 1: Catalog -> /Pages 2 0 R
    # 2: Pages -> /Kids [...]
    # 3: Font F1 (Helvetica WinAnsiEncoding)
    # 4: Font F2 (Helvetica-Bold WinAnsiEncoding)
    # 5 + 2*i: Page object
    # 6 + 2*i: Content stream
    objects: list[bytes] = []
    page_ids: list[int] = []
    for idx in range(len(page_streams)):
        page_ids.append(5 + 2 * idx)

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(f"<< /Type /Pages /Kids [{kids_str}] /Count {len(page_ids)} >>".encode("ascii"))
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")

    for idx, stream in enumerate(page_streams):
        page_id = 5 + 2 * idx
        content_id = page_id + 1
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
            f"/Contents {content_id} 0 R >>".encode("ascii")
        )
        objects.append(
            f"<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream"
        )

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: list[int] = [0]
    for obj_id, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out.extend(f"{obj_id} 0 obj\n".encode("ascii"))
        out.extend(body)
        out.extend(b"\nendobj\n")

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    out.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(out)


def _export_pdf(payload: dict[str, Any]) -> tuple[int, int]:
    ruta = str(payload["ruta"])
    agrupacion = str(payload["agrupacion"])
    version_nombre = str(payload.get("version_nombre") or "Actual")

    if agrupacion == "encuentros":
        encuentros = list(payload.get("encuentros") or [])
        streams = _render_encuentros_pdf_pages(encuentros, version_nombre)
        pdf_bytes = _build_pdf_document(streams)
        _ensure_parent_dir(ruta)
        with open(ruta, "wb") as f:
            f.write(pdf_bytes)
        return len(streams), len(encuentros)

    matrices = list(payload.get("matrices") or [])
    if not matrices:
        raise ValueError("No hay horarios disponibles para exportar en la selección actual.")

    total_pages = len(matrices)
    streams = [
        _render_matrix_pdf_page(matrix, agrupacion, version_nombre, idx + 1, total_pages)
        for idx, matrix in enumerate(matrices)
    ]
    pdf_bytes = _build_pdf_document(streams)
    _ensure_parent_dir(ruta)
    with open(ruta, "wb") as f:
        f.write(pdf_bytes)
    total_celdas = sum(len(m.get("celdas", [])) for m in matrices)
    return len(matrices), total_celdas


# ---------------------------------------------------------------------------
# Generador .xlsx (openpyxl con estilos + respaldo XML stdlib)
# ---------------------------------------------------------------------------

def _build_encuentros_sheets(payload: dict[str, Any]) -> tuple[list[tuple[str, list[str], list[list[Any]]]], int]:
    encuentros = list(payload.get("encuentros") or [])
    docentes = list(payload.get("docentes_disponibilidad") or [])

    enc_rows: list[list[Any]] = []
    for enc in encuentros:
        enc_rows.append([
            enc.get("pe", ""),
            enc.get("periodo", ""),
            enc.get("grupo_letra", ""),
            enc.get("asignatura", ""),
            enc.get("docente", ""),
            int(enc.get("horas_semanales", 0)),
            enc.get("contrato", "PTC"),
        ])

    disp_rows: list[list[Any]] = []
    for doc in docentes:
        apellidos, nombre = _split_nombre_apellidos(str(doc.get("nombre", "")))
        dias = list(doc.get("dias") or ["", "", "", "", ""])
        while len(dias) < 5:
            dias.append("")
        disp_rows.append([
            apellidos,
            nombre,
            doc.get("correo") or "",
            dias[0],
            dias[1],
            dias[2],
            dias[3],
            dias[4],
            int(doc.get("hd", 0)),
            int(doc.get("ha", 0)),
            int(doc.get("holgura", 0)),
            doc.get("comentarios") or "",
        ])

    sheets = [
        ("GRUPO_ASIG", ENCUENTROS_HEADERS, enc_rows),
        ("Copia de Respuestas de formular", DISPONIBILIDAD_HEADERS, disp_rows),
    ]
    return sheets, len(enc_rows)


def _export_xlsx(payload: dict[str, Any]) -> tuple[int, int]:
    ruta = str(payload["ruta"])
    agrupacion = str(payload["agrupacion"])
    version_nombre = str(payload.get("version_nombre") or "Actual")
    _ensure_parent_dir(ruta)

    if agrupacion == "encuentros":
        sheets, total_rows = _build_encuentros_sheets(payload)
        if openpyxl is None:
            _write_xlsx_stdlib(ruta, sheets)
            return len(sheets), total_rows

        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        header_fill = PatternFill("solid", fgColor="FF1E293B")
        header_font = Font(bold=True, color="FFFFFFFF", size=10)
        for sheet_name, headers, rows in sheets:
            ws = wb.create_sheet(title=sheet_name[:31])
            ws.append(headers)
            for col_idx in range(1, len(headers) + 1):
                cell = ws.cell(row=1, column=col_idx)
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center", vertical="center")
            for row in rows:
                ws.append(row)
            for col_idx, header in enumerate(headers, start=1):
                max_w = max([len(str(header))] + [len(str(r[col_idx - 1])) for r in rows])
                col_letter = openpyxl.utils.get_column_letter(col_idx)
                ws.column_dimensions[col_letter].width = min(max(max_w + 4, 10), 42)
        wb.save(ruta)
        return len(sheets), total_rows

    matrices = list(payload.get("matrices") or [])
    if not matrices:
        raise ValueError("No hay horarios disponibles para exportar en la selección actual.")

    if openpyxl is None:
        used_names: set[str] = set()
        sheets_stdlib: list[tuple[str, list[str], list[list[Any]]]] = []
        headers = ["Hora", *[d[1] for d in DIAS]]
        total_celdas = 0
        for matrix in matrices:
            slots = _group_cells_by_slot(matrix.get("celdas", []))
            total_celdas += len(matrix.get("celdas", []))
            rows: list[list[Any]] = []
            for bloque_num, bloque_label in BLOQUES:
                row: list[Any] = [bloque_label]
                for dia_num, _ in DIAS:
                    entries = slots.get((dia_num, bloque_num), [])
                    row.append(_format_cell_text(entries, agrupacion, single_line=True) if entries else "")
                rows.append(row)
            sheets_stdlib.append((_safe_sheet_name(str(matrix.get("titulo", "Horario")), used_names), headers, rows))
        _write_xlsx_stdlib(ruta, sheets_stdlib)
        return len(matrices), total_celdas

    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    used_names: set[str] = set()
    thin = Side(style="thin", color="FFCBD5E1")
    grid_border = Border(left=thin, right=thin, top=thin, bottom=thin)
    header_fill = PatternFill("solid", fgColor="FF1E293B")
    header_font = Font(bold=True, color="FFFFFFFF", size=10)
    hour_fill = PatternFill("solid", fgColor="FFF8FAFC")
    hour_font = Font(bold=True, color="FF1E293B", size=10)

    total_celdas = 0
    for matrix in matrices:
        sheet_title = _safe_sheet_name(str(matrix.get("titulo", "Horario")), used_names)
        ws = wb.create_sheet(title=sheet_title)
        ws["A1"] = str(matrix.get("titulo", "Horario"))
        ws["A1"].font = Font(bold=True, size=14, color="FF0F172A")
        ws["A2"] = f"{matrix.get('subtitulo', '')} · Versión: {version_nombre}".strip(" ·")
        ws["A2"].font = Font(size=10, color="FF475569")

        headers = ["Hora", *[d[1] for d in DIAS]]
        for col_idx, h_label in enumerate(headers, start=1):
            c = ws.cell(row=4, column=col_idx, value=h_label)
            c.fill = header_fill
            c.font = header_font
            c.alignment = Alignment(horizontal="center", vertical="center")
            c.border = grid_border

        slots = _group_cells_by_slot(matrix.get("celdas", []))
        total_celdas += len(matrix.get("celdas", []))

        for row_offset, (bloque_num, bloque_label) in enumerate(BLOQUES):
            excel_row = 5 + row_offset
            ws.row_dimensions[excel_row].height = 42
            hc = ws.cell(row=excel_row, column=1, value=bloque_label)
            hc.fill = hour_fill
            hc.font = hour_font
            hc.alignment = Alignment(horizontal="center", vertical="center")
            hc.border = grid_border

            for dia_offset, (dia_num, _) in enumerate(DIAS):
                excel_col = 2 + dia_offset
                entries = slots.get((dia_num, bloque_num), [])
                cell = ws.cell(row=excel_row, column=excel_col)
                cell.border = grid_border
                if entries:
                    cell.value = _format_cell_text(entries, agrupacion, single_line=False)
                    cell.fill = PatternFill("solid", fgColor=_hex_to_xlsx_argb(entries[0].get("color")))
                    cell.font = Font(bold=False, size=9.5, color="FF0F172A")
                    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
                else:
                    cell.value = ""
                    cell.alignment = Alignment(horizontal="center", vertical="center")

        ws.column_dimensions["A"].width = 16
        for col_letter in ("B", "C", "D", "E", "F"):
            ws.column_dimensions[col_letter].width = 28

    wb.save(ruta)
    return len(matrices), total_celdas


# ---------------------------------------------------------------------------
# Generador .csv (UTF-8 con BOM para compatibilidad directa en Excel)
# ---------------------------------------------------------------------------

def _export_csv(payload: dict[str, Any]) -> tuple[int, int]:
    ruta = str(payload["ruta"])
    agrupacion = str(payload["agrupacion"])
    _ensure_parent_dir(ruta)

    if agrupacion == "encuentros":
        encuentros = list(payload.get("encuentros") or [])
        with open(ruta, "w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(ENCUENTROS_HEADERS)
            for enc in encuentros:
                writer.writerow([
                    enc.get("pe", ""),
                    enc.get("periodo", ""),
                    enc.get("grupo_letra", ""),
                    enc.get("asignatura", ""),
                    enc.get("docente", ""),
                    int(enc.get("horas_semanales", 0)),
                    enc.get("contrato", "PTC"),
                ])
        return 1, len(encuentros)

    matrices = list(payload.get("matrices") or [])
    if not matrices:
        raise ValueError("No hay horarios disponibles para exportar en la selección actual.")

    total_celdas = 0
    with open(ruta, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Entidad", "Hora", *[d[1] for d in DIAS]])
        for matrix in matrices:
            titulo = str(matrix.get("titulo", ""))
            slots = _group_cells_by_slot(matrix.get("celdas", []))
            total_celdas += len(matrix.get("celdas", []))
            for bloque_num, bloque_label in BLOQUES:
                row = [titulo, bloque_label]
                for dia_num, _ in DIAS:
                    entries = slots.get((dia_num, bloque_num), [])
                    row.append(_format_cell_text(entries, agrupacion, single_line=True) if entries else "")
                writer.writerow(row)
    return len(matrices), total_celdas


def export_schedule(payload: dict[str, Any]) -> dict[str, Any]:
    formato = str(payload.get("formato", "")).lower().strip()
    agrupacion = str(payload.get("agrupacion", "")).lower().strip()
    ruta = str(payload.get("ruta", "")).strip()

    if not ruta:
        raise ValueError("La ruta de destino es obligatoria.")
    if agrupacion not in {"grupo", "docente", "asignatura", "encuentros"}:
        raise ValueError(f"Agrupación no soportada: '{agrupacion}'.")

    if formato == "pdf":
        paginas, total = _export_pdf(payload)
    elif formato == "xlsx":
        paginas, total = _export_xlsx(payload)
    elif formato == "csv":
        paginas, total = _export_csv(payload)
    else:
        raise ValueError(f"Formato de exportación no soportado: '{formato}'.")

    noun = "páginas" if formato == "pdf" else ("hojas" if formato == "xlsx" else "archivo")
    return {
        "ok": True,
        "ruta": ruta,
        "formato": formato,
        "agrupacion": agrupacion,
        "paginas_o_hojas": paginas,
        "total_celdas": total,
        "mensaje": f"Exportación completada ({paginas} {noun}, {total} registros).",
    }


def main() -> int:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconf = getattr(stream, "reconfigure", None)
        if callable(reconf):
            reconf(encoding="utf-8")
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw)
        result = export_schedule(payload)
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as exc:  # noqa: BLE001
        sys.stderr.write(str(exc))
        sys.stdout.write(
            json.dumps(
                {
                    "ok": False,
                    "ruta": str(payload.get("ruta", "")) if "payload" in locals() and isinstance(payload, dict) else "",
                    "formato": str(payload.get("formato", "pdf")) if "payload" in locals() and isinstance(payload, dict) else "pdf",
                    "agrupacion": str(payload.get("agrupacion", "grupo")) if "payload" in locals() and isinstance(payload, dict) else "grupo",
                    "paginas_o_hojas": 0,
                    "total_celdas": 0,
                    "mensaje": str(exc),
                },
                ensure_ascii=False,
            )
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
