import csv
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import openpyxl  # type: ignore

import exportador  # type: ignore
import importador  # type: ignore


def _sample_grupo_35h_payload(ruta: str, formato: str) -> dict:
    asignaturas = [
        ("Fundamentos Matemáticos", "María del Carmen Mijangos", "#DBEAFE", 7),
        ("Programación I", "Carlos Pérez López", "#DCFCE7", 6),
        ("Inglés I", "Laura Sofía Gómez", "#FEF3C7", 5),
        ("Física General", "Roberto Díaz", "#FCE7F3", 5),
        ("Química Básica", "Ana Lucía Torres", "#EDE9FE", 4),
        ("Habilidades de Comunicación", "Jorge Ramírez", "#FFEDD5", 4),
        ("Tutoría Académica", "María del Carmen Mijangos", "#E0F2FE", 4),
    ]
    celdas = []
    slot_idx = 0
    for asig, doc, color, horas in asignaturas:
        for _ in range(horas):
            dia = (slot_idx // 7) + 1
            bloque = (slot_idx % 7) + 1
            celdas.append(
                {
                    "dia": dia,
                    "bloque": bloque,
                    "asignatura": asig,
                    "docente": doc,
                    "grupo": "IT2iD.01.A",
                    "color": color,
                    "fija": slot_idx < 2,
                }
            )
            slot_idx += 1

    assert len(celdas) == 35
    return {
        "ruta": ruta,
        "formato": formato,
        "agrupacion": "grupo",
        "version_nombre": "Versión 1 (Publicada)",
        "matrices": [
            {
                "id": "IT2iD.01.A",
                "titulo": "IT2iD.01.A",
                "subtitulo": "Programa IT2iD · Periodo 01 · 35 horas semanales",
                "total_horas": 35,
                "celdas": celdas,
            }
        ],
    }


class ExportadorTests(unittest.TestCase):
    def test_export_grupo_it2id_01_a_35_horas_pdf_xlsx_csv(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            # 1. PDF
            pdf_path = os.path.join(tmpdir, "horario_01A.pdf")
            res_pdf = exportador.export_schedule(_sample_grupo_35h_payload(pdf_path, "pdf"))
            self.assertTrue(res_pdf["ok"])
            self.assertEqual(res_pdf["paginas_o_hojas"], 1)
            self.assertEqual(res_pdf["total_celdas"], 35)
            with open(pdf_path, "rb") as f:
                raw_pdf = f.read()
            self.assertTrue(raw_pdf.startswith(b"%PDF-1.4"))
            self.assertTrue(raw_pdf.strip().endswith(b"%%EOF"))
            self.assertIn(b"/Count 1", raw_pdf)
            self.assertIn(b"IT2iD.01.A", raw_pdf)

            # 2. XLSX
            xlsx_path = os.path.join(tmpdir, "horario_01A.xlsx")
            res_xlsx = exportador.export_schedule(_sample_grupo_35h_payload(xlsx_path, "xlsx"))
            self.assertTrue(res_xlsx["ok"])
            self.assertEqual(res_xlsx["paginas_o_hojas"], 1)
            self.assertEqual(res_xlsx["total_celdas"], 35)

            wb = openpyxl.load_workbook(xlsx_path)
            self.assertEqual(wb.sheetnames, ["IT2iD.01.A"])
            ws = wb["IT2iD.01.A"]
            self.assertEqual(ws["A1"].value, "IT2iD.01.A")
            self.assertEqual(ws["A4"].value, "Hora")
            self.assertEqual(ws["B4"].value, "Lunes")
            populated = 0
            for row in range(5, 13):
                for col in range(2, 7):
                    val = ws.cell(row=row, column=col).value
                    if val and str(val).strip():
                        populated += 1
            self.assertEqual(populated, 35)

            # 3. CSV
            csv_path = os.path.join(tmpdir, "horario_01A.csv")
            res_csv = exportador.export_schedule(_sample_grupo_35h_payload(csv_path, "csv"))
            self.assertTrue(res_csv["ok"])
            self.assertEqual(res_csv["total_celdas"], 35)
            with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
                rows = list(csv.reader(f))
            self.assertEqual(rows[0], ["Entidad", "Hora", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes"])
            self.assertEqual(len(rows), 9)  # header + 8 bloques
            csv_populated = sum(1 for r in rows[1:] for cell in r[2:] if cell.strip())
            self.assertEqual(csv_populated, 35)

    def test_export_docente_y_asignatura_multigrupo(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            payload = {
                "ruta": os.path.join(tmpdir, "por_asignatura.xlsx"),
                "formato": "xlsx",
                "agrupacion": "asignatura",
                "version_nombre": "Versión 2",
                "matrices": [
                    {
                        "id": "asig-mat",
                        "titulo": "Matemáticas Discretas",
                        "subtitulo": "2 grupos asignados · 4 horas",
                        "total_horas": 4,
                        "celdas": [
                            {
                                "dia": 1,
                                "bloque": 1,
                                "asignatura": "Matemáticas Discretas",
                                "docente": "Docente Uno",
                                "grupo": "IT2iD.01.A",
                                "color": "#DBEAFE",
                                "fija": False,
                            },
                            {
                                "dia": 1,
                                "bloque": 1,
                                "asignatura": "Matemáticas Discretas",
                                "docente": "Docente Dos",
                                "grupo": "IT2iD.01.B",
                                "color": "#DBEAFE",
                                "fija": True,
                            },
                        ],
                    },
                    {
                        "id": "asig-prog",
                        "titulo": "Programación II",
                        "subtitulo": "1 grupo · 2 horas",
                        "total_horas": 2,
                        "celdas": [
                            {
                                "dia": 2,
                                "bloque": 3,
                                "asignatura": "Programación II",
                                "docente": "Docente Tres",
                                "grupo": "IT2iD.04.A",
                                "color": "#DCFCE7",
                                "fija": False,
                            }
                        ],
                    },
                ],
            }
            res = exportador.export_schedule(payload)
            self.assertTrue(res["ok"])
            self.assertEqual(res["paginas_o_hojas"], 2)
            self.assertEqual(res["total_celdas"], 3)

            wb = openpyxl.load_workbook(payload["ruta"])
            self.assertEqual(len(wb.sheetnames), 2)
            ws_mat = wb["Matemáticas Discretas"]
            lunes_8 = str(ws_mat["B5"].value)
            self.assertIn("IT2iD.01.A", lunes_8)
            self.assertIn("IT2iD.01.B", lunes_8)

            # Verificar también PDF multipágina por docente
            payload_doc = {
                "ruta": os.path.join(tmpdir, "por_docente.pdf"),
                "formato": "pdf",
                "agrupacion": "docente",
                "version_nombre": "Versión 2",
                "matrices": payload["matrices"],
            }
            res_pdf = exportador.export_schedule(payload_doc)
            self.assertEqual(res_pdf["paginas_o_hojas"], 2)
            with open(payload_doc["ruta"], "rb") as f:
                pdf_data = f.read()
            self.assertIn(b"/Count 2", pdf_data)

    def test_export_encuentros_ciclo_cerrado_reimportable(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            xlsx_path = os.path.join(tmpdir, "catalogo_cerrado.xlsx")
            payload = {
                "ruta": xlsx_path,
                "formato": "xlsx",
                "agrupacion": "encuentros",
                "version_nombre": "Catálogo",
                "encuentros": [
                    {
                        "pe": "IT2iD",
                        "periodo": "01",
                        "grupo_letra": "A",
                        "asignatura": "Fundamentos Matemáticos",
                        "docente": "María del Carmen Mijangos",
                        "horas_semanales": 7,
                        "contrato": "PTC",
                    },
                    {
                        "pe": "IT2iD",
                        "periodo": "01",
                        "grupo_letra": "A",
                        "asignatura": "Inglés I",
                        "docente": "Laura Gómez",
                        "horas_semanales": 5,
                        "contrato": "PA",
                    },
                ],
                "docentes_disponibilidad": [
                    {
                        "nombre": "María del Carmen Mijangos",
                        "correo": "mmijangos@uni.edu",
                        "dias": ["08 - 09, 09 - 10, 10 - 11", "08 - 09, 09 - 10", "08 - 09, 09 - 10", "10 - 11", ""],
                        "hd": 8,
                        "ha": 7,
                        "holgura": 1,
                        "comentarios": "Disponible por las mañanas",
                    },
                    {
                        "nombre": "Laura Gómez",
                        "correo": "lgomez@uni.edu",
                        "dias": ["11 - 12, 12 - 13", "11 - 12, 12 - 13", "11 - 12, 12 - 13", "", ""],
                        "hd": 6,
                        "ha": 5,
                        "holgura": 1,
                        "comentarios": "",
                    },
                ],
            }
            res = exportador.export_schedule(payload)
            self.assertTrue(res["ok"])
            self.assertEqual(res["paginas_o_hojas"], 2)
            self.assertEqual(res["total_celdas"], 2)

            inspected = importador.inspect_file({"ruta": xlsx_path, "tipo": "completo"})
            self.assertTrue(inspected["ok"], msg=f"Errores al reimportar: {inspected.get('errores')}")
            resumen = inspected["resumen_entidades"]
            self.assertEqual(resumen["grupos"], 1)
            self.assertEqual(resumen["asignaturas"], 2)
            self.assertEqual(resumen["docentes"], 2)
            self.assertEqual(resumen["encuentros"], 2)
            self.assertEqual(resumen["docentes_sin_disponibilidad"], [])


if __name__ == "__main__":
    unittest.main()
