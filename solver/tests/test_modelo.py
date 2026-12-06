"""Tests unitarios y de escala para solver/validacion.py, modelo.py y solver.py."""

from __future__ import annotations

from collections import defaultdict
import json
import os
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import solver as solver_cli  # noqa: E402
from validacion import build_effective_slots  # noqa: E402


ALL_SLOTS = [[d, h] for d in range(1, 6) for h in range(1, 9)]


def assert_hard_constraints(
    testcase: unittest.TestCase,
    data: dict,
    result: dict,
) -> None:
    testcase.assertIn(result["estado"], ("OPTIMAL", "FEASIBLE"))
    celdas = result["celdas"]
    enc_by_id = {e["id"]: e for e in data["encuentros"]}
    effective = build_effective_slots(data)

    counts_per_enc: dict[str, int] = defaultdict(int)
    seen_grupo_slot: set[tuple[str, int, int]] = set()
    seen_doc_slot: set[tuple[str, int, int]] = set()
    placed_slots: set[tuple[str, int, int]] = set()

    for cell in celdas:
        enc_id = cell["encuentro"]
        dia = cell["dia"]
        hora = cell["hora"]
        testcase.assertIn(enc_id, enc_by_id)
        # H4: solo slots permitidos F_e
        testcase.assertIn((dia, hora), effective[enc_id])

        enc = enc_by_id[enc_id]
        # H2: un grupo, una clase por slot
        g_key = (enc["grupo"], dia, hora)
        testcase.assertNotIn(g_key, seen_grupo_slot, f"Choque de grupo en {g_key}")
        seen_grupo_slot.add(g_key)

        # H3: un docente, una clase por slot
        d_key = (enc["docente"], dia, hora)
        testcase.assertNotIn(d_key, seen_doc_slot, f"Choque de docente en {d_key}")
        seen_doc_slot.add(d_key)

        counts_per_enc[enc_id] += 1
        placed_slots.add((enc_id, dia, hora))

    # H1: cobertura completa
    for enc_id, enc in enc_by_id.items():
        testcase.assertEqual(
            counts_per_enc[enc_id],
            enc["horas"],
            f"Cobertura incompleta en {enc_id}",
        )

    divided_days = 0
    slots_by_enc_day: dict[tuple[str, int], list[int]] = defaultdict(list)
    for cell in celdas:
        slots_by_enc_day[(cell["encuentro"], cell["dia"])].append(cell["hora"])
    for hours in slots_by_enc_day.values():
        ordered = sorted(hours)
        testcase.assertTrue(
            all(current == previous + 1 for previous, current in zip(ordered, ordered[1:])),
            "H10: un encuentro quedó dividido en bloques en el mismo día",
        )
        if ordered and any(current != previous + 1 for previous, current in zip(ordered, ordered[1:])):
            divided_days += 1
    testcase.assertEqual(result["kpis"]["bloques_divididos_por_dia"], divided_days)

    cells_by_enc = {enc_id: set() for enc_id in enc_by_id}
    for cell in celdas:
        cells_by_enc[cell["encuentro"]].add((cell["dia"], cell["hora"]))
    for enc_id, enc in enc_by_id.items():
        if enc.get("es_tutoria"):
            for day, hour in cells_by_enc[enc_id]:
                other_hours = [
                    other_hour
                    for other_id, other in enc_by_id.items()
                    if other["grupo"] == enc["grupo"] and other_id != enc_id
                    for other_day, other_hour in cells_by_enc[other_id]
                    if other_day == day
                ]
                testcase.assertTrue(any(h < hour for h in other_hours), f"H11: tutoría {enc_id} es la primera clase del día")
                testcase.assertTrue(any(h > hour for h in other_hours), f"H11: tutoría {enc_id} es la última clase del día")

        host = enc.get("grupo_acoplado_id")
        if host:
            for day, hour in cells_by_enc[enc_id]:
                testcase.assertFalse(any(
                    other["grupo"] == host and (day, hour) in cells_by_enc[other_id]
                    for other_id, other in enc_by_id.items()
                ), f"H12: {enc_id} coincide con el grupo anfitrión {host}")
                testcase.assertFalse(any(
                    other_id != enc_id
                    and other.get("grupo_acoplado_id") == host
                    and (day, hour) in cells_by_enc[other_id]
                    for other_id, other in enc_by_id.items()
                ), f"H12: dos clases acopladas a {host} coinciden")

    # Pins respetados
    for pin in data.get("pins") or []:
        testcase.assertIn((pin["encuentro"], pin["dia"], pin["hora"]), placed_slots)


class ModeloSolverTests(unittest.TestCase):
    def test_h11_tutoria_interior_en_dia_que_empieza_a_las_10_y_termina_a_las_14(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "G1-TUT", "grupo": "G1", "asignatura": "Tutoría grupal",
                    "docente": "DT", "horas": 1, "es_tutoria": True,
                    "slots_permitidos": [[1, 4]],
                },
                {
                    "id": "G1-ANTES", "grupo": "G1", "asignatura": "Materia inicial",
                    "docente": "DA", "horas": 1, "slots_permitidos": [[1, 3]],
                },
                {
                    "id": "G1-DESPUES", "grupo": "G1", "asignatura": "Materia final",
                    "docente": "DB", "horas": 1, "slots_permitidos": [[1, 6]],
                },
            ]
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0, res["conflictos"])
        assert_hard_constraints(self, data, res)
        tutor_cell = next(c for c in res["celdas"] if c["encuentro"] == "G1-TUT")
        self.assertEqual((tutor_cell["dia"], tutor_cell["hora"]), (1, 4))

    def test_h11_diagnostica_tutoria_fijada_en_un_extremo_del_dia(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "G1-TUT", "grupo": "G1", "asignatura": "Tutoría grupal",
                    "docente": "DT", "horas": 1, "es_tutoria": True,
                    "slots_permitidos": [[1, 3], [1, 5]],
                },
                {
                    "id": "G1-ANTES", "grupo": "G1", "asignatura": "Materia inicial",
                    "docente": "DA", "horas": 1, "slots_permitidos": [[1, 4]],
                },
                {
                    "id": "G1-DESPUES", "grupo": "G1", "asignatura": "Materia final",
                    "docente": "DB", "horas": 1, "slots_permitidos": [[1, 6]],
                },
            ],
            "pins": [{"encuentro": "G1-TUT", "dia": 1, "hora": 3}],
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        self.assertTrue(any(
            c["tipo"] == "tutoria_sin_dia_valido" and c["entidad"] == "G1-TUT"
            for c in res["conflictos"]
        ), res["conflictos"])

    def test_h12_ubica_encuentro_en_hueco_del_anfitrion_sin_duplicarlo(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "G3-CALC", "grupo": "G3", "asignatura": "Cálculo Integral",
                    "docente": "DC", "horas": 1, "grupo_acoplado_id": "G5A",
                    "slots_permitidos": [[1, 1], [1, 2]],
                },
                {
                    "id": "G5A-ALG", "grupo": "G5A", "asignatura": "Álgebra",
                    "docente": "DA", "horas": 1, "slots_permitidos": [[1, 1]],
                },
            ]
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0, res["conflictos"])
        assert_hard_constraints(self, data, res)
        coupled_cells = [c for c in res["celdas"] if c["encuentro"] == "G3-CALC"]
        self.assertEqual(len(coupled_cells), 1)
        self.assertEqual((coupled_cells[0]["dia"], coupled_cells[0]["hora"]), (1, 2))

    def test_h12_rechaza_dos_acoples_en_el_mismo_slot(self) -> None:
        one_slot = [[1, 2]]
        data = {
            "encuentros": [
                {
                    "id": "G3-CALC", "grupo": "G3", "asignatura": "Cálculo Integral",
                    "docente": "DC", "horas": 1, "grupo_acoplado_id": "G5A",
                    "slots_permitidos": one_slot,
                },
                {
                    "id": "G4-POO", "grupo": "G4", "asignatura": "Programación Orientada a Objetos",
                    "docente": "DP", "horas": 1, "grupo_acoplado_id": "G5A",
                    "slots_permitidos": one_slot,
                },
            ]
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        self.assertTrue(any(c["tipo"] == "acople_sin_huecos" for c in res["conflictos"]), res["conflictos"])

    def test_h10_impide_bloques_separados_y_diagnostica_encuentro_dia(self) -> None:
        data = {
            "encuentros": [{
                "id": "G1-E1",
                "grupo": "G1",
                "asignatura": "Cálculo de Varias Variables",
                "docente": "D1",
                "horas": 2,
                "slots_permitidos": [[1, 1], [1, 4]],
            }],
            "fase1_time_limit_seconds": 10,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        self.assertEqual(res["estado"], "INFEASIBLE")
        self.assertTrue(any(
            c["tipo"] == "h10_sesion_dividida"
            and c["entidad"] == "G1-E1"
            and "lunes (día 1)" in c["detalle"]
            for c in res["conflictos"]
        ), res["conflictos"])

    def test_caso_pequeno_con_pins_y_bloques_de_2h(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "IT2iD.01.A-MATE",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Matemáticas",
                    "docente": "Docente A",
                    "horas": 6,
                    "slots_permitidos": ALL_SLOTS,
                },
                {
                    "id": "IT2iD.01.A-FIS",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Física",
                    "docente": "Docente B",
                    "horas": 4,
                    "slots_permitidos": ALL_SLOTS,
                },
            ],
            "pins": [{"encuentro": "IT2iD.01.A-MATE", "dia": 1, "hora": 1}],
            "fase1_time_limit_seconds": 15,
            "time_limit_seconds": 15,
        }

        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0)
        assert_hard_constraints(self, data, res)
        self.assertGreaterEqual(res["kpis"]["pct_bloques_2h"], 0.99)
        self.assertEqual(res["kpis"]["sueltas_evitables"], 0)
        self.assertEqual(res["conflictos"], [])

    def test_infactible_docente_con_mas_horas_que_slots_disponibles(self) -> None:
        # Docente A tiene 8 horas asignadas (4 + 4) pero solo 5 slots disponibles
        five_slots = [[1, 1], [1, 2], [2, 1], [2, 2], [3, 1]]
        data = {
            "encuentros": [
                {
                    "id": "IT2iD.01.A-E1",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Mate",
                    "docente": "Docente Sobrecargado",
                    "horas": 4,
                    "slots_permitidos": five_slots,
                },
                {
                    "id": "IT2iD.01.B-E2",
                    "grupo": "IT2iD.01.B",
                    "asignatura": "Física",
                    "docente": "Docente Sobrecargado",
                    "horas": 4,
                    "slots_permitidos": five_slots,
                },
            ],
            "docentes_disponibilidad": {"Docente Sobrecargado": five_slots},
        }

        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        self.assertEqual(res["estado"], "INFEASIBLE")
        self.assertEqual(res["celdas"], [])
        self.assertIsNone(res["kpis"])
        tipos = {c["tipo"] for c in res["conflictos"]}
        self.assertIn("docente_sin_capacidad", tipos)
        doc_conf = next(c for c in res["conflictos"] if c["tipo"] == "docente_sin_capacidad")
        self.assertEqual(doc_conf["entidad"], "Docente Sobrecargado")
        self.assertEqual(doc_conf["requerido"], 8)
        self.assertEqual(doc_conf["disponible"], 5)
        self.assertEqual(doc_conf["faltante"], 3)

    def test_infactible_encuentro_sin_slots_y_grupo_mayor_40h(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "E1",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "A1",
                    "docente": "D1",
                    "horas": 6,
                    "slots_permitidos": [[1, 1], [1, 2], [1, 3]],
                },
                {
                    "id": "E2",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "A2",
                    "docente": "D2",
                    "horas": 36,
                    "slots_permitidos": ALL_SLOTS,
                },
            ]
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        tipos = {c["tipo"] for c in res["conflictos"]}
        self.assertIn("encuentro_sin_slots", tipos)
        self.assertIn("grupo_excede_40h", tipos)

    def test_escala_ejemplo_75_encuentros_20_grupos_19_docentes(self) -> None:
        # 9 grupos completos (35 h cada uno: 7+6+6+5+4+4+3 = 35) + 11 grupos parciales = 75 encuentros
        full_groups = [
            f"IT2iD.{per}.{let}"
            for per in ("01", "04", "07")
            for let in ("A", "B", "C")
        ]
        partial_groups = [f"IT2iD.10.{chr(65 + i)}" for i in range(11)]
        cargas_full = [7, 6, 6, 5, 4, 4, 3]  # 7 encuentros -> 35 h

        encuentros = []
        doc_counter = 0
        # 9 * 7 = 63 encuentros en grupos completos
        for g in full_groups:
            for j, h in enumerate(cargas_full):
                doc_id = f"Docente_{(doc_counter % 19) + 1:02d}"
                doc_counter += 1
                # Dar algo de restricción realista pero factible por docente
                slots = [
                    [d, hr]
                    for d in range(1, 6)
                    for hr in range(1, 9)
                    if not (d == 5 and hr >= 7 and (doc_counter % 2 == 0))
                ]
                encuentros.append({
                    "id": f"{g}-A{j + 1}",
                    "grupo": g,
                    "asignatura": f"Asignatura_{j + 1}",
                    "docente": doc_id,
                    "horas": h,
                    "slots_permitidos": slots,
                })

        # 12 encuentros distribuidos en los 11 grupos parciales -> total 75 encuentros
        for idx in range(12):
            g = partial_groups[idx % len(partial_groups)]
            doc_id = f"Docente_{(doc_counter % 19) + 1:02d}"
            doc_counter += 1
            encuentros.append({
                "id": f"{g}-P{idx + 1}",
                "grupo": g,
                "asignatura": f"Estadia_{idx + 1}",
                "docente": doc_id,
                "horas": 4,
                "slots_permitidos": ALL_SLOTS,
            })

        self.assertEqual(len(encuentros), 75)

        data = {
            "encuentros": encuentros,
            "fase1_time_limit_seconds": 30,
            "time_limit_seconds": 25,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0, f"Conflictos inesperados: {res['conflictos']}")
        assert_hard_constraints(self, data, res)
        self.assertLessEqual(res["kpis"]["huecos_grupo"], 1.0)
        self.assertEqual(res["kpis"]["dias_vacios_grupos_completos"], 0)
        self.assertGreaterEqual(res["gap"], 0.0)

    def test_cli_stdin_stdout_codigos_salida(self) -> None:
        solver_py = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "solver.py"))
        bad_payload = json.dumps({
            "encuentros": [
                {
                    "id": "E1",
                    "grupo": "G1",
                    "asignatura": "A1",
                    "docente": "D1",
                    "horas": 4,
                    "slots_permitidos": [[1, 1]],
                }
            ]
        })
        proc = subprocess.run(
            [sys.executable, solver_py],
            input=bad_payload,
            text=True,
            capture_output=True,
            encoding="utf-8",
            check=False,
        )
        self.assertEqual(proc.returncode, 2)
        parsed = json.loads(proc.stdout)
        self.assertEqual(parsed["estado"], "INFEASIBLE")

    def test_siete_horas_prefiere_2_2_2_1_sobre_3_2_2(self) -> None:
        data = {
            "encuentros": [
                {
                    "id": "IT2iD.01.A-FUND",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Fundamentos Matemáticos",
                    "docente": "Docente M",
                    "horas": 7,
                    "slots_permitidos": ALL_SLOTS,
                }
            ],
            "fase1_time_limit_seconds": 10,
            "time_limit_seconds": 10,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0)
        assert_hard_constraints(self, data, res)
        self.assertEqual(res["kpis"]["sueltas_evitables"], 0)
        # 6 de las 7 horas (85.7 %) en bloques de 2 h, sin bloques de 3 h
        self.assertGreaterEqual(res["kpis"]["pct_bloques_2h"], 6 / 7 - 1e-4)
        tipos_v = {v["tipo"] for v in res["violaciones_blandas"]}
        self.assertNotIn("bloque_3h", tipos_v)
        self.assertNotIn("bloque_4plus", tipos_v)

    def test_huecos_en_extremos_no_se_penalizan(self) -> None:
        # Solo permite horas 3..6 (deja vacías horas 1-2 y 7-8 en los extremos)
        mid_slots = [[d, h] for d in range(1, 6) for h in range(3, 7)]
        data = {
            "encuentros": [
                {
                    "id": "G1-E1",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Física",
                    "docente": "Docente P",
                    "horas": 4,
                    "slots_permitidos": mid_slots,
                }
            ],
            "fase1_time_limit_seconds": 10,
            "time_limit_seconds": 10,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0)
        assert_hard_constraints(self, data, res)
        self.assertEqual(res["kpis"]["huecos_grupo"], 0.0)
        self.assertEqual(res["kpis"]["huecos_docente"], 0.0)

    def test_h10_rechaza_disponibilidad_fragmentada_en_el_mismo_dia(self) -> None:
        # No hay ningún día con 4 slots consecutivos ni combinaciones de un solo bloque.
        fragmented = [[1, 1], [1, 3], [1, 5], [2, 1], [2, 3]]
        data = {
            "encuentros": [
                {
                    "id": "IT2iD.01.A-FRAG",
                    "grupo": "IT2iD.01.A",
                    "asignatura": "Taller Fragmentado",
                    "docente": "Docente Frag",
                    "horas": 4,
                    "slots_permitidos": fragmented,
                }
            ],
            "fase1_time_limit_seconds": 10,
            "time_limit_seconds": 10,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 2)
        self.assertEqual(res["estado"], "INFEASIBLE")
        self.assertTrue(any(c["tipo"] == "h10_sesion_dividida" for c in res["conflictos"]))

    def test_nueve_grupos_completos_sin_bloques_divididos_por_dia(self) -> None:
        full_groups = [
            f"IT2iD.{per}.{let}"
            for per in ("01", "04", "07")
            for let in ("A", "B", "C")
        ]
        cargas = [7, 6, 6, 5, 4, 4, 3]  # 35 h por grupo
        encuentros = []
        doc_idx = 0
        for g in full_groups:
            for j, h in enumerate(cargas):
                doc_id = f"Docente_{(doc_idx % 15) + 1:02d}"
                doc_idx += 1
                encuentros.append({
                    "id": f"{g}-M{j + 1}",
                    "grupo": g,
                    "asignatura": f"Materia_{j + 1}",
                    "docente": doc_id,
                    "horas": h,
                    "slots_permitidos": ALL_SLOTS,
                })
        data = {
            "encuentros": encuentros,
            "fase1_time_limit_seconds": 30,
            "time_limit_seconds": 25,
        }
        res, code = solver_cli.run_from_dict(data)
        self.assertEqual(code, 0, res["conflictos"])
        assert_hard_constraints(self, data, res)
        self.assertLessEqual(res["kpis"]["huecos_grupo"], 1.0)
        self.assertEqual(res["kpis"]["sueltas_evitables"], 0)
        self.assertEqual(res["kpis"]["dias_vacios_grupos_completos"], 0)
        self.assertEqual(res["kpis"]["bloques_divididos_por_dia"], 0)


if __name__ == "__main__":
    unittest.main()
