"""Tests unitarios para solver/importador.py (Fase 2)."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import importador  # noqa: E402


def write_xlsx_helper(path: str, sheets: list[tuple[str, list[str], list[list[object]]]]) -> None:
    if importador.openpyxl is not None:
        wb = importador.openpyxl.Workbook()
        first = True
        for name, headers, rows in sheets:
            ws = wb.active if first else wb.create_sheet()
            first = False
            ws.title = name[:31]
            ws.append(headers)
            for row in rows:
                ws.append(row)
        wb.save(path)
    else:
        importador._write_xlsx_stdlib(path, sheets)


def build_sample_75_workbook(path: str) -> None:
    """Construye un .xlsx con escala realista del ejemplo:
    75 encuentros, 20 grupos, 28 asignaturas y 19 docentes.
    """
    grupos = (
        [("IT2iD", "01", chr(65 + i)) for i in range(7)]
        + [("IT2iD", "04", chr(65 + i)) for i in range(7)]
        + [("IT2iD", "07", chr(65 + i)) for i in range(6)]
    )
    assert len(grupos) == 20

    asigs_01 = [f"Materia Base {i:02d}" for i in range(1, 11)]
    asigs_04 = [f"Materia Intermedia {i:02d}" for i in range(1, 10)]
    asigs_07 = [f"Materia Avanzada {i:02d}" for i in range(1, 10)]
    assert len(asigs_01) + len(asigs_04) + len(asigs_07) == 28

    docentes_enc = [
        ("María del Carmen Mijangos Córdova", "PTC"),
        ("José Ángel Pérez López", "PTC"),
        ("Ana Sofía Ramírez Díaz", "PA"),
        ("Luis Fernando Gómez Cruz", "PA"),
        ("Carlos Eduardo Hernández Ruiz", "PTC"),
        ("Patricia Guadalupe Torres Vega", "PA"),
        ("Miguel Alejandro Morales Ortiz", "PTC"),
        ("Lucía Valentina Castro Méndez", "PA"),
        ("Jorge Alberto Navarro Flores", "PTC"),
        ("Elena Beatriz Domínguez Silva", "PA"),
        ("Ricardo Iván Herrera Juárez", "PTC"),
        ("Gabriela Montserrat Aguilar Peña", "PA"),
        ("Héctor Manuel Vargas León", "PTC"),
        ("Daniela Alejandra Mendoza Ríos", "PA"),
        ("Óscar Eduardo Salazar Chávez", "PTC"),
        ("Verónica Isabel Guzmán Reyes", "PA"),
        ("Raúl Antonio Delgado Campos", "PTC"),
        ("Mónica Liliana Romero Vázquez", "PA"),
        ("Ali Santiago López Zunun", "PTC"),
    ]
    assert len(docentes_enc) == 19

    enc_rows: list[list[object]] = []
    doc_idx = 0
    for g_idx, (pe, per, letra) in enumerate(grupos):
        pool = asigs_01 if per == "01" else (asigs_04 if per == "04" else asigs_07)
        count = 4 if g_idx < 15 else 3
        for j in range(count):
            asig = pool[(g_idx * 3 + j) % len(pool)]
            doc_nombre, contrato = docentes_enc[doc_idx % len(docentes_enc)]
            if doc_idx % 5 == 0:
                doc_nombre = doc_nombre.upper()
            horas = 5 if j == 0 else 4
            enc_rows.append([pe, per, letra, asig, doc_nombre, horas, contrato])
            doc_idx += 1

    assert len(enc_rows) == 75

    disp_rows: list[list[object]] = []
    for idx, (full_name, _) in enumerate(docentes_enc):
        parts = full_name.split(" ")
        nombre = " ".join(parts[:-2])
        apellidos = " ".join(parts[-2:])
        disp_rows.append(
            [
                apellidos,
                nombre,
                f"doc{idx + 1}@uni.edu",
                "08 - 09, 09 - 10, 10 - 11, 11 - 12",
                "08 - 09, 09 - 10, 12 - 13, 13 - 14",
                "08 - 09, 09 - 10, 10 - 11",
                "10 - 11, 11 - 12, 12 - 13, 13 - 14",
                "" if idx % 3 == 0 else "08 - 09, 09 - 10",
                15,
                10,
                5,
                "Comentario de prueba fuera del solver",
            ]
        )

    write_xlsx_helper(
        path,
        [
            (
                "GRUPO_ASIG",
                ["PE", "PERIODO", "GRUPO", "ASIGNATURA", "NOMBRE COMPLETO", "# HS", "DOCENTE.CONTRATO"],
                enc_rows,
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
                disp_rows,
            ),
        ],
    )


class ImportadorTests(unittest.TestCase):
    def test_escala_completa_75_encuentros_20_grupos_28_asigs_19_docentes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            xlsx_path = os.path.join(tmp, "ProyectoHorarios_sim.xlsx")
            build_sample_75_workbook(xlsx_path)

            lectores = ("openpyxl", "stdlib") if importador.openpyxl is not None else ("stdlib",)
            for lector in lectores:
                res = importador.inspect_file(
                    {"ruta": xlsx_path, "tipo": "completo", "lector_forzado": lector}
                )
                self.assertTrue(res["ok"], f"Falló con lector {lector}: {res['errores_bloqueantes']}")
                self.assertFalse(res["tiene_errores_bloqueantes"])
                self.assertEqual(res["resumen_entidades"]["encuentros"], 75)
                self.assertEqual(res["resumen_entidades"]["grupos"], 20)
                self.assertEqual(res["resumen_entidades"]["asignaturas"], 28)
                self.assertEqual(res["resumen_entidades"]["docentes"], 19)
                self.assertEqual(res["resumen_entidades"]["docentes_sin_disponibilidad"], [])

                maria = next(
                    d
                    for d in res["registros"]["docentes"]
                    if "MIJANGOS" in d["nombre_norm"]
                )
                self.assertEqual(maria["slots_disponibles"], 15)

    def test_errores_por_fila_en_disponibilidad_y_encuentros(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            xlsx_path = os.path.join(tmp, "errores.xlsx")
            write_xlsx_helper(
                xlsx_path,
                [
                    (
                        "GRUPO_ASIG",
                        ["PE", "PERIODO", "GRUPO", "ASIGNATURA1", "NOMBRE COMPLETO", "# HS", "DOCENTE.CONTRATO"],
                        [
                            ["IT2iD", "01", "A", "Física", "Docente Uno", 12, "PTC"],
                            ["IT2iD", "", "A", "Mate", "Docente Dos", 6, "PA"],
                        ],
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
                        ],
                        [["Uno", "Docente", "a@b.c", "07 - 08", "08 - 09", "", "invalido", ""]],
                    ),
                ],
            )

            res = importador.inspect_file({"ruta": xlsx_path, "tipo": "completo"})
            self.assertFalse(res["ok"])
            self.assertTrue(res["tiene_errores_bloqueantes"])
            self.assertEqual(len(res["hojas_preview"][0]["errores"]), 2)
            self.assertEqual(len(res["hojas_preview"][1]["errores"]), 1)

    def test_csv_latin1_punto_y_coma_y_variantes_encabezado(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = os.path.join(tmp, "encuentros.csv")
            contenido = (
                "PE;GRADO;GRUPO;MATERIA;DOCENTE;HORAS;CONTRATO\n"
                "IT2iD;01;A;Física;María José López;6;PTC\n"
                "IT2iD;01;A;Matemáticas;José Ángel Pérez;7;PA\n"
            )
            with open(csv_path, "wb") as fh:
                fh.write(contenido.encode("latin-1"))

            res = importador.inspect_file({"ruta": csv_path, "tipo": "encuentros"})
            self.assertTrue(res["ok"], res["errores_bloqueantes"])
            self.assertEqual(res["codificacion"], "latin-1")
            self.assertEqual(res["separador"], ";")
            self.assertEqual(res["resumen_entidades"]["encuentros"], 2)
            self.assertEqual(len(res["resumen_entidades"]["docentes_sin_disponibilidad"]), 2)

    def test_importa_tipo_tutoria_y_grupo_anfitrion_opcionales(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            xlsx_path = os.path.join(tmp, "h11_h12.xlsx")
            write_xlsx_helper(
                xlsx_path,
                [(
                    "GRUPO_ASIG",
                    ["PE", "PERIODO", "GRUPO", "ASIGNATURA", "DOCENTE", "HORAS", "TIPO", "GRUPO_ACOPLADO"],
                    [
                        ["IT2iD", "03", "A", "Tutoría Grupal", "Docente Uno", 1, "TUTORIA", ""],
                        ["IT2iD", "03", "A", "Cálculo Integral", "Docente Dos", 5, "", "IT2iD.05.A"],
                        ["IT2iD", "03", "B", "Tutoría para rezago", "Docente Tres", 1, "", ""],
                    ],
                )],
            )

            res = importador.inspect_file({"ruta": xlsx_path, "tipo": "encuentros"})
            self.assertTrue(res["ok"], res["errores_bloqueantes"])
            tutoring, coupled, inferred_tutoring = res["registros"]["encuentros"]
            self.assertTrue(tutoring["es_tutoria"])
            self.assertIsNone(tutoring["grupo_acoplado_id"])
            self.assertFalse(coupled["es_tutoria"])
            self.assertEqual(coupled["grupo_acoplado_id"], "IT2iD.05.A")
            self.assertTrue(inferred_tutoring["es_tutoria"])

    def test_rechaza_xls_antiguo_y_genera_plantillas(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            xls_path = os.path.join(tmp, "viejo.xls")
            with open(xls_path, "wb") as fh:
                fh.write(b"fake xls")
            res = importador.inspect_file({"ruta": xls_path, "tipo": "completo"})
            self.assertTrue(res["tiene_errores_bloqueantes"])
            self.assertIn(".xlsx", res["errores_bloqueantes"][0])

            tpl_xlsx = os.path.join(tmp, "plantilla.xlsx")
            out_x = importador.write_template(
                {"tipo": "completo", "formato": "xlsx", "ruta_destino": tpl_xlsx}
            )
            self.assertTrue(out_x["ok"])
            re_check = importador.inspect_file({"ruta": tpl_xlsx, "tipo": "completo"})
            self.assertTrue(re_check["ok"], re_check["errores_bloqueantes"])

            tpl_csv = os.path.join(tmp, "plantilla.csv")
            out_c = importador.write_template(
                {"tipo": "encuentros", "formato": "csv", "ruta_destino": tpl_csv}
            )
            self.assertTrue(out_c["ok"])
            re_check_c = importador.inspect_file({"ruta": tpl_csv, "tipo": "encuentros"})
            self.assertTrue(re_check_c["ok"], re_check_c["errores_bloqueantes"])


if __name__ == "__main__":
    unittest.main()
