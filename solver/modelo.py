"""Modelo matemático CP-SAT del problema de horarios (01-modelo-matematico.md).

ÚNICO sitio con:
  - Variable de decisión x[e,t] ∈ {0,1} (solo t ∈ F_e)
  - Restricciones duras H1-H4, H10-H12 y pins
  - Heurística voraz como hint inicial (no como solución final)
  - Función objetivo en orden: bloques de 2 h > huecos internos > balance de carga
  - Resolución en dos fases (factibilidad -> optimización) y cálculo de KPIs / gap
"""

from __future__ import annotations

from collections import defaultdict
import os
import time
from typing import Any

from ortools.sat.python import cp_model

from validacion import build_effective_slots, normalize_slot


DEFAULT_PESOS: dict[str, int] = {
    "bloque_1h": 1000,
    "bloque_3h": 300,
    "bloque_4plus": 500,
    "hueco": 100,
    "hueco_docente": 30,
    "balance": 20,
    "balance_docente": 5,
}


class _BestSolutionTracker(cp_model.CpSolverSolutionCallback):
    def __init__(self) -> None:
        super().__init__()
        self.solutions_found = 0
        self.best_objective: float | None = None

    def on_solution_callback(self) -> None:
        self.solutions_found += 1
        self.best_objective = self.ObjectiveValue()


def construir_hint_voraz(
    encuentros: list[dict[str, Any]],
    effective_slots: dict[str, set[tuple[int, int]]],
    pins_by_enc: dict[str, set[tuple[int, int]]],
) -> dict[str, set[tuple[int, int]]]:
    """Heurística voraz: encuentros más difíciles primero (menor holgura / |F_e|).

    Solo produce un hint inicial para CP-SAT; no garantiza optimalidad ni factibilidad global.
    """
    assigned: dict[str, set[tuple[int, int]]] = {str(e["id"]): set() for e in encuentros}
    grupo_busy: set[tuple[str, int, int]] = set()
    doc_busy: set[tuple[str, int, int]] = set()

    # Pre-colocar pins
    for enc in encuentros:
        enc_id = str(enc["id"])
        g = str(enc["grupo"])
        d = str(enc["docente"])
        for dia, hora in sorted(pins_by_enc.get(enc_id, set())):
            assigned[enc_id].add((dia, hora))
            grupo_busy.add((g, dia, hora))
            doc_busy.add((d, dia, hora))

    # Ordenar más difíciles primero: menor holgura (|F_e| - h_e), menor |F_e|, mayor h_e
    ordered = sorted(
        encuentros,
        key=lambda e: (
            len(effective_slots[str(e["id"])]) - int(e["horas"]),
            len(effective_slots[str(e["id"])]),
            -int(e["horas"]),
            str(e["id"]),
        ),
    )

    for enc in ordered:
        enc_id = str(enc["id"])
        g = str(enc["grupo"])
        d = str(enc["docente"])
        target_h = int(enc["horas"])
        slots_e = effective_slots[enc_id]

        def is_free(dia: int, hora: int) -> bool:
            return (
                (dia, hora) in slots_e
                and (dia, hora) not in assigned[enc_id]
                and (g, dia, hora) not in grupo_busy
                and (d, dia, hora) not in doc_busy
            )

        # Intentar primero bloques de 2 h en días distintos
        days_used = {dia for dia, _ in assigned[enc_id]}
        remaining = target_h - len(assigned[enc_id])

        # Pasada 1: pares consecutivos en días aún sin esa materia
        for dia in range(1, 6):
            if remaining < 2:
                break
            if dia in days_used:
                continue
            for hora in range(1, 8):
                if is_free(dia, hora) and is_free(dia, hora + 1):
                    assigned[enc_id].update({(dia, hora), (dia, hora + 1)})
                    grupo_busy.update({(g, dia, hora), (g, dia, hora + 1)})
                    doc_busy.update({(d, dia, hora), (d, dia, hora + 1)})
                    days_used.add(dia)
                    remaining -= 2
                    break

        # Pasada 2: pares consecutivos en cualquier día libre
        while remaining >= 2:
            placed_pair = False
            for dia in range(1, 6):
                for hora in range(1, 8):
                    if is_free(dia, hora) and is_free(dia, hora + 1):
                        assigned[enc_id].update({(dia, hora), (dia, hora + 1)})
                        grupo_busy.update({(g, dia, hora), (g, dia, hora + 1)})
                        doc_busy.update({(d, dia, hora), (d, dia, hora + 1)})
                        remaining -= 2
                        placed_pair = True
                        break
                if placed_pair:
                    break
            if not placed_pair:
                break

        # Pasada 3: horas sueltas en slots libres
        if remaining > 0:
            for dia in range(1, 6):
                for hora in range(1, 9):
                    if remaining == 0:
                        break
                    if is_free(dia, hora):
                        assigned[enc_id].add((dia, hora))
                        grupo_busy.add((g, dia, hora))
                        doc_busy.add((d, dia, hora))
                        remaining -= 1
                if remaining == 0:
                    break

    return assigned


def _count_available_pairs(slots: set[tuple[int, int]]) -> int:
    """Cuenta pares consecutivos máximos disjuntos de 2 h disponibles en F_e."""
    total_pairs = 0
    for dia in range(1, 6):
        hours = sorted(h for d, h in slots if d == dia)
        idx = 0
        while idx + 1 < len(hours):
            if hours[idx + 1] == hours[idx] + 1:
                total_pairs += 1
                idx += 2
            else:
                idx += 1
    return total_pairs


def _explain_block_cause(enc_id: str, h_e: int, effective_slots: dict[str, set[tuple[int, int]]]) -> str:
    slots = effective_slots.get(enc_id, set())
    max_pairs = _count_available_pairs(slots)
    needed_pairs = h_e // 2
    if max_pairs < needed_pairs:
        return (
            f"Causa: su máscara F_e ({len(slots)} slots) solo permite {max_pairs} par(es) "
            f"consecutivos de 2 h de los {needed_pairs} necesarios."
        )
    return (
        "Causa: competencia de horario con otros encuentros del mismo grupo o docente "
        "dentro del límite de tiempo."
    )


def _calcular_kpis_y_violaciones(
    encuentros: list[dict[str, Any]],
    celdas: list[dict[str, Any]],
    effective_slots: dict[str, set[tuple[int, int]]] | None = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    enc_slots: dict[str, dict[int, set[int]]] = defaultdict(lambda: defaultdict(set))
    grp_slots: dict[str, dict[int, set[int]]] = defaultdict(lambda: defaultdict(set))
    doc_slots: dict[str, dict[int, set[int]]] = defaultdict(lambda: defaultdict(set))
    enc_by_id = {str(e["id"]): e for e in encuentros}

    for cell in celdas:
        enc_id = str(cell["encuentro"])
        dia = int(cell["dia"])
        hora = int(cell["hora"])
        enc = enc_by_id[enc_id]
        enc_slots[enc_id][dia].add(hora)
        grp_slots[str(enc["grupo"])][dia].add(hora)
        doc_slots[str(enc["docente"])][dia].add(hora)

    total_horas = sum(int(e["horas"]) for e in encuentros)
    horas_en_2h = 0
    sueltas_evitables = 0
    violaciones: list[dict[str, Any]] = []

    for enc in encuentros:
        enc_id = str(enc["id"])
        h_e = int(enc["horas"])
        singles_enc = 0
        for dia in range(1, 6):
            hours_day = sorted(enc_slots[enc_id].get(dia, set()))
            if not hours_day:
                continue
            # Descomponer en bloques consecutivos máximos
            run_len = 1
            for idx in range(1, len(hours_day) + 1):
                if idx < len(hours_day) and hours_day[idx] == hours_day[idx - 1] + 1:
                    run_len += 1
                else:
                    if run_len == 2:
                        horas_en_2h += 2
                    elif run_len == 1:
                        singles_enc += 1
                    elif run_len == 3:
                        cause = (
                            f" {_explain_block_cause(enc_id, h_e, effective_slots)}"
                            if effective_slots is not None
                            else ""
                        )
                        violaciones.append({
                            "tipo": "bloque_3h",
                            "encuentro": enc_id,
                            "grupo": str(enc["grupo"]),
                            "docente": str(enc["docente"]),
                            "dia": dia,
                            "detalle": f"{enc['grupo']} · {enc['asignatura']} ({enc['docente']}): bloque de 3 h el día {dia}.{cause}",
                        })
                    else:
                        cause = (
                            f" {_explain_block_cause(enc_id, h_e, effective_slots)}"
                            if effective_slots is not None
                            else ""
                        )
                        violaciones.append({
                            "tipo": "bloque_4plus",
                            "encuentro": enc_id,
                            "grupo": str(enc["grupo"]),
                            "docente": str(enc["docente"]),
                            "dia": dia,
                            "detalle": f"{enc['grupo']} · {enc['asignatura']} ({enc['docente']}): bloque de {run_len} h el día {dia}.{cause}",
                        })
                    run_len = 1

        evitable = max(0, singles_enc - (h_e % 2))
        sueltas_evitables += evitable
        if evitable > 0:
            cause = (
                f" {_explain_block_cause(enc_id, h_e, effective_slots)}"
                if effective_slots is not None
                else ""
            )
            violaciones.append({
                "tipo": "hora_suelta_evitable",
                "encuentro": enc_id,
                "grupo": str(enc["grupo"]),
                "docente": str(enc["docente"]),
                "dia": None,
                "detalle": (
                    f"{enc['grupo']} · {enc['asignatura']} ({enc['docente']}): {evitable} hora(s) suelta(s) evitable(s) "
                    f"({singles_enc} sueltas totales, mínimo teórico {h_e % 2}).{cause}"
                ),
            })

    # Huecos internos y días vacíos por grupo
    grupo_carga_total: dict[str, int] = defaultdict(int)
    for enc in encuentros:
        grupo_carga_total[str(enc["grupo"])] += int(enc["horas"])

    grupos_unicos = sorted(grupo_carga_total.keys())
    total_huecos_grupo = 0
    dias_vacios_completos = 0

    for g in grupos_unicos:
        huecos_g = 0
        for dia in range(1, 6):
            hs = sorted(grp_slots[g].get(dia, set()))
            if not hs:
                if grupo_carga_total[g] >= 25:
                    dias_vacios_completos += 1
                    violaciones.append({
                        "tipo": "dia_vacio_grupo_completo",
                        "encuentro": None,
                        "grupo": g,
                        "docente": None,
                        "dia": dia,
                        "detalle": f"Grupo completo {g} quedó sin clases el día {dia}.",
                    })
                continue
            gap_d = (hs[-1] - hs[0] + 1) - len(hs)
            huecos_g += gap_d
            if gap_d > 0:
                violaciones.append({
                    "tipo": "hueco_grupo",
                    "encuentro": None,
                    "grupo": g,
                    "docente": None,
                    "dia": dia,
                    "detalle": f"Grupo {g}: {gap_d} h de hueco interno el día {dia}.",
                })
        total_huecos_grupo += huecos_g

    docentes_unicos = sorted({str(e["docente"]) for e in encuentros})
    total_huecos_docente = 0
    for d in docentes_unicos:
        for dia in range(1, 6):
            hs = sorted(doc_slots[d].get(dia, set()))
            if not hs:
                continue
            gap_d = (hs[-1] - hs[0] + 1) - len(hs)
            total_huecos_docente += gap_d

    pct_2h = (horas_en_2h / total_horas) if total_horas > 0 else 0.0
    huecos_grupo_media = total_huecos_grupo / max(1, len(grupos_unicos))
    huecos_docente_media = total_huecos_docente / max(1, len(docentes_unicos))
    bloques_divididos = 0
    for enc_days in enc_slots.values():
        for hours in enc_days.values():
            ordered_hours = sorted(hours)
            run_count = sum(
                1
                for idx, hour in enumerate(ordered_hours)
                if idx == 0 or hour != ordered_hours[idx - 1] + 1
            )
            if run_count > 1:
                bloques_divididos += 1

    kpis = {
        "pct_bloques_2h": round(pct_2h, 4),
        "huecos_grupo": round(huecos_grupo_media, 4),
        "huecos_docente": round(huecos_docente_media, 4),
        "sueltas_evitables": int(sueltas_evitables),
        "dias_vacios_grupos_completos": int(dias_vacios_completos),
        "bloques_divididos_por_dia": int(bloques_divididos),
        "total_horas": int(total_horas),
    }
    return kpis, violaciones


def _add_internal_gaps_terms(
    model: cp_model.CpModel,
    occ_by_day: dict[int, dict[int, Any]],
    prefix: str,
    weight: int,
    obj_terms: list[Any],
) -> None:
    if weight <= 0:
        return
    for dia in range(1, 6):
        day_occ = occ_by_day[dia]
        # Si no hay ninguna posible clase ese día, no hay huecos
        if all(isinstance(day_occ[h], int) and day_occ[h] == 0 for h in range(1, 9)):
            continue
        has_before: dict[int, cp_model.IntVar] = {}
        has_after: dict[int, cp_model.IntVar] = {}
        for h in range(1, 9):
            hb = model.NewBoolVar(f"{prefix}_hb_{dia}_{h}")
            ha = model.NewBoolVar(f"{prefix}_ha_{dia}_{h}")
            has_before[h] = hb
            has_after[h] = ha

        for h in range(1, 9):
            occ = day_occ[h]
            model.Add(has_before[h] >= occ)
            if h > 1:
                model.Add(has_before[h] >= has_before[h - 1])
            model.Add(has_after[h] >= occ)
            if h < 8:
                model.Add(has_after[h] >= has_after[h + 1])

            gap_h = model.NewBoolVar(f"{prefix}_gap_{dia}_{h}")
            model.Add(gap_h >= has_before[h] + has_after[h] - occ - 1)
            obj_terms.append(weight * gap_h)


def resolver_horario(data: dict[str, Any]) -> dict[str, Any]:
    start_ts = time.perf_counter()
    encuentros: list[dict[str, Any]] = data.get("encuentros") or []
    effective_slots = build_effective_slots(data)

    pesos_raw = data.get("pesos") or {}
    pesos = {**DEFAULT_PESOS, **{k: int(v) for k, v in pesos_raw.items() if v is not None}}

    pins_by_enc: dict[str, set[tuple[int, int]]] = defaultdict(set)
    for pin in data.get("pins") or []:
        enc_id = str(pin["encuentro"])
        slot = normalize_slot((pin["dia"], pin["hora"]))
        if slot is not None:
            pins_by_enc[enc_id].add(slot)

    model = cp_model.CpModel()

    # Variable de decisión x[e, t] ∈ {0,1} solo para t ∈ F_e (H4 por construcción)
    x: dict[tuple[str, int, int], cp_model.IntVar] = {}
    h10_assumptions: list[cp_model.IntVar] = []
    h10_by_assumption: dict[int, tuple[dict[str, Any], int]] = {}
    h11_assumptions: list[cp_model.IntVar] = []
    h11_by_assumption: dict[int, tuple[dict[str, Any], int]] = {}
    h12_assumptions: list[cp_model.IntVar] = []
    h12_by_assumption: dict[int, dict[str, Any]] = {}
    enc_by_grupo: dict[str, list[dict[str, Any]]] = defaultdict(list)
    enc_by_docente: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for enc in encuentros:
        enc_id = str(enc["id"])
        enc_by_grupo[str(enc["grupo"])].append(enc)
        enc_by_docente[str(enc["docente"])].append(enc)
        for dia, hora in sorted(effective_slots[enc_id]):
            x[(enc_id, dia, hora)] = model.NewBoolVar(f"x_{enc_id}_{dia}_{hora}")

    # H10: las horas de cada encuentro en un día deben formar un único bloque.
    # Las asunciones permiten identificar encuentro/día en un núcleo infactible.
    for idx_e, enc in enumerate(encuentros):
        enc_id = str(enc["id"])
        for dia in range(1, 6):
            assumption = model.NewBoolVar(f"h10_{idx_e}_{dia}")
            h10_assumptions.append(assumption)
            h10_by_assumption[assumption.Index()] = (enc, dia)
            for hora in range(1, 7):
                x_h = x.get((enc_id, dia, hora), 0)
                x_next = x.get((enc_id, dia, hora + 1), 0)
                x_after = x.get((enc_id, dia, hora + 2), 0)
                model.Add(x_h + x_after - 1 <= x_next).OnlyEnforceIf(assumption)
            # La implicación local solicitada detecta 1-0-1. Para huecos más
            # largos, propagar cada par hasta la siguiente hora fuerza toda
            # la secuencia intermedia sin enumerar cada hora interior.
            for primera in range(1, 9):
                for ultima in range(primera + 3, 9):
                    x_primera = x.get((enc_id, dia, primera), 0)
                    x_ultima = x.get((enc_id, dia, ultima), 0)
                    x_siguiente = x.get((enc_id, dia, primera + 1), 0)
                    model.Add(x_primera + x_ultima - 1 <= x_siguiente).OnlyEnforceIf(assumption)
    # H11: una tutoría requiere otra clase del mismo grupo antes y después,
    # sin contar ninguna hora de su propio encuentro.
    for idx_e, enc in enumerate(encuentros):
        if not enc.get("es_tutoria", False):
            continue
        enc_id = str(enc["id"])
        grupo = str(enc["grupo"])
        other_ids = [
            str(other["id"])
            for other in enc_by_grupo[grupo]
            if str(other["id"]) != enc_id
        ]
        for dia in range(1, 6):
            assumption = model.NewBoolVar(f"h11_{idx_e}_{dia}")
            h11_assumptions.append(assumption)
            h11_by_assumption[assumption.Index()] = (enc, dia)
            for hora in range(1, 9):
                var = x.get((enc_id, dia, hora))
                if var is None:
                    continue
                before = [
                    x[(other_id, dia, prior)]
                    for other_id in other_ids
                    for prior in range(1, hora)
                    if (other_id, dia, prior) in x
                ]
                after = [
                    x[(other_id, dia, later)]
                    for other_id in other_ids
                    for later in range(hora + 1, 9)
                    if (other_id, dia, later) in x
                ]
                model.Add(var <= sum(before)).OnlyEnforceIf(assumption)
                model.Add(var <= sum(after)).OnlyEnforceIf(assumption)

    # H1: Cobertura completa
    for enc in encuentros:
        enc_id = str(enc["id"])
        h_e = int(enc["horas"])
        vars_e = [x[(enc_id, d, h)] for (d, h) in effective_slots[enc_id]]
        model.Add(sum(vars_e) == h_e)

        # Pins fijados
        for dia, hora in pins_by_enc.get(enc_id, set()):
            model.Add(x[(enc_id, dia, hora)] == 1)

    # H2: Un grupo, una clase por slot
    o_occ: dict[str, dict[int, dict[int, Any]]] = {}
    for grupo, encs_g in enc_by_grupo.items():
        o_occ[grupo] = {d: {} for d in range(1, 6)}
        for dia in range(1, 6):
            for hora in range(1, 9):
                vars_slot = [
                    x[(str(e["id"]), dia, hora)]
                    for e in encs_g
                    if (str(e["id"]), dia, hora) in x
                ]
                if not vars_slot:
                    o_occ[grupo][dia][hora] = 0
                elif len(vars_slot) == 1:
                    o_occ[grupo][dia][hora] = vars_slot[0]
                else:
                    occ = model.NewBoolVar(f"o_{grupo}_{dia}_{hora}")
                    model.Add(sum(vars_slot) == occ)
                    o_occ[grupo][dia][hora] = occ

    # H12: cada clase acoplada usa un hueco del horario de su anfitrión,
    # y los encuentros acoplados al mismo grupo tampoco pueden solaparse.
    coupled_by_host: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for idx_e, enc in enumerate(encuentros):
        host_raw = enc.get("grupo_acoplado_id")
        host = str(host_raw).strip() if host_raw else ""
        if not host:
            continue
        coupled_by_host[host].append(enc)
        assumption = model.NewBoolVar(f"h12_{idx_e}")
        h12_assumptions.append(assumption)
        h12_by_assumption[assumption.Index()] = enc
        for dia, hora in effective_slots[str(enc["id"])]:
            var = x.get((str(enc["id"]), dia, hora))
            host_occ = o_occ.get(host, {}).get(dia, {}).get(hora, 0)
            if var is not None:
                model.Add(var + host_occ <= 1).OnlyEnforceIf(assumption)

    for host, coupled_encounters in coupled_by_host.items():
        for dia in range(1, 6):
            for hora in range(1, 9):
                vars_slot = [
                    x[(str(enc["id"]), dia, hora)]
                    for enc in coupled_encounters
                    if (str(enc["id"]), dia, hora) in x
                ]
                if len(vars_slot) > 1:
                    first_enc = coupled_encounters[0]
                    assumption = next(
                        literal
                        for literal in h12_assumptions
                        if h12_by_assumption[literal.Index()] is first_enc
                    )
                    model.Add(sum(vars_slot) <= 1).OnlyEnforceIf(assumption)

    model.AddAssumptions(h10_assumptions + h11_assumptions + h12_assumptions)

    # H3: Un docente, una clase por slot
    p_occ: dict[str, dict[int, dict[int, Any]]] = {}
    for docente, encs_d in enc_by_docente.items():
        p_occ[docente] = {d: {} for d in range(1, 6)}
        for dia in range(1, 6):
            for hora in range(1, 9):
                vars_slot = [
                    x[(str(e["id"]), dia, hora)]
                    for e in encs_d
                    if (str(e["id"]), dia, hora) in x
                ]
                if not vars_slot:
                    p_occ[docente][dia][hora] = 0
                elif len(vars_slot) == 1:
                    p_occ[docente][dia][hora] = vars_slot[0]
                else:
                    occ = model.NewBoolVar(f"p_{docente}_{dia}_{hora}")
                    model.Add(sum(vars_slot) == occ)
                    p_occ[docente][dia][hora] = occ

    # Hint voraz inicial para Fase 1
    hint_assign = construir_hint_voraz(encuentros, effective_slots, pins_by_enc)
    for (enc_id, dia, hora), var in x.items():
        model.AddHint(var, 1 if (dia, hora) in hint_assign.get(enc_id, set()) else 0)

    # ---------- Fase 1: Factibilidad ----------
    fase1_limit = float(data.get("fase1_time_limit_seconds") or 30)
    workers = min(8, os.cpu_count() or 4)

    solver_f1 = cp_model.CpSolver()
    solver_f1.parameters.max_time_in_seconds = fase1_limit
    solver_f1.parameters.stop_after_first_solution = True
    solver_f1.parameters.num_search_workers = workers

    status_f1 = solver_f1.Solve(model)
    if status_f1 not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        elapsed = round(time.perf_counter() - start_ts, 3)
        h10_core = []
        h11_h12_core = []
        if status_f1 == cp_model.INFEASIBLE:
            for assumption_index in solver_f1.SufficientAssumptionsForInfeasibility():
                entry = h10_by_assumption.get(assumption_index)
                if entry is not None:
                    enc, dia = entry
                    dia_nombre = ("lunes", "martes", "miércoles", "jueves", "viernes")[dia - 1]
                    h10_core.append({
                        "tipo": "h10_sesion_dividida",
                        "entidad": str(enc["id"]),
                        "detalle": (
                            f"H10: el encuentro {enc['id']} · {enc['asignatura']} "
                            f"del grupo {enc['grupo']} no puede formar un único bloque consecutivo "
                            f"el {dia_nombre} (día {dia}) con sus slots permitidos, pins y los encuentros que comparten grupo o docente."
                        ),
                        "requerido": None,
                        "disponible": sum(1 for d, _ in effective_slots[str(enc["id"])] if d == dia),
                        "faltante": None,
                    })
                tutor_entry = h11_by_assumption.get(assumption_index)
                if tutor_entry is not None:
                    enc, dia = tutor_entry
                    dia_nombre = ("lunes", "martes", "miércoles", "jueves", "viernes")[dia - 1]
                    h11_h12_core.append({
                        "tipo": "tutoria_sin_dia_valido",
                        "entidad": str(enc["id"]),
                        "detalle": (
                            f"H11: la tutoría '{enc['asignatura']}' del grupo {enc['grupo']} "
                            f"no puede quedar entre otras clases el {dia_nombre} (día {dia}); "
                            "revisa sus slots permitidos y los horarios de las demás clases del grupo."
                        ),
                        "requerido": None,
                        "disponible": None,
                        "faltante": None,
                    })
                coupled_enc = h12_by_assumption.get(assumption_index)
                if coupled_enc is not None:
                    h11_h12_core.append({
                        "tipo": "acople_sin_huecos",
                        "entidad": str(coupled_enc["id"]),
                        "detalle": (
                            f"H12: '{coupled_enc['asignatura']}' del grupo {coupled_enc['grupo']} "
                            f"no cabe en los huecos del grupo anfitrión {coupled_enc['grupo_acoplado_id']}."
                        ),
                        "requerido": None,
                        "disponible": None,
                        "faltante": None,
                    })
        infeasible_conflicts = h10_core + h11_h12_core or [{
            "tipo": "modelo_infactible_cpsat",
            "entidad": "carrera",
            "detalle": (
                "El solver CP-SAT no encontró una asignación que satisfaga H1–H4, H10–H12 y los pins actuales "
                "(incluye disponibilidad y choques de grupo/docente)."
            ),
            "requerido": None,
            "disponible": None,
            "faltante": None,
        }]
        return {
            "estado": "INFEASIBLE",
            "gap": 0.0,
            "tiempo_segundos": elapsed,
            "celdas": [],
            "kpis": None,
            "violaciones_blandas": [],
            "conflictos": infeasible_conflicts,
        }

    # Guardar solución factible de Fase 1 como punto de partida garantizado
    f1_solution = {(k): solver_f1.Value(var) for k, var in x.items()}

    # ---------- Fase 2: Objetivo y optimización ----------
    obj_terms: list[Any] = []

    # 1º — Bloques de 2 h (prioridad absoluta, blanda)
    w_1h = pesos["bloque_1h"]
    w_3h = pesos["bloque_3h"]
    w_4p = pesos["bloque_4plus"]

    for idx_e, enc in enumerate(encuentros):
        enc_id = str(enc["id"])
        h_e = int(enc["horas"])
        singles_vars: list[cp_model.IntVar] = []

        for dia in range(1, 6):
            c = {h: x.get((enc_id, dia, h), 0) for h in range(1, 9)}
            if all(isinstance(v, int) and v == 0 for v in c.values()):
                continue

            for h in range(1, 9):
                if isinstance(c[h], int) and c[h] == 0:
                    continue
                prev_c = c[h - 1] if h > 1 else 0
                next_c = c[h + 1] if h < 8 else 0
                is_1h = model.NewBoolVar(f"b1_{idx_e}_{dia}_{h}")
                model.Add(is_1h >= c[h] - prev_c - next_c)
                singles_vars.append(is_1h)

            # Bloques de 3 h exactas: c[h-1]==0, c[h]==1, c[h+1]==1, c[h+2]==1, c[h+3]==0
            if w_3h > 0:
                for h in range(1, 7):
                    if any(isinstance(c[k], int) and c[k] == 0 for k in (h, h + 1, h + 2)):
                        continue
                    prev_c = c[h - 1] if h > 1 else 0
                    after_c = c[h + 3] if h + 3 <= 8 else 0
                    is_3h = model.NewBoolVar(f"b3_{idx_e}_{dia}_{h}")
                    model.Add(
                        is_3h >= c[h] + c[h + 1] + c[h + 2] - prev_c - after_c - 2
                    )
                    obj_terms.append(w_3h * is_3h)

            # Bloques de 4+ h: penaliza cada ventana de 4 horas seguidas
            if w_4p > 0:
                for h in range(1, 6):
                    if any(isinstance(c[k], int) and c[k] == 0 for k in (h, h + 1, h + 2, h + 3)):
                        continue
                    is_4p = model.NewBoolVar(f"b4_{idx_e}_{dia}_{h}")
                    model.Add(is_4p >= c[h] + c[h + 1] + c[h + 2] + c[h + 3] - 3)
                    obj_terms.append(w_4p * is_4p)

        if singles_vars and w_1h > 0:
            min_inevitable = h_e % 2
            evitable_1h = model.NewIntVar(0, h_e, f"ev1_{idx_e}")
            model.Add(evitable_1h >= sum(singles_vars) - min_inevitable)
            obj_terms.append(w_1h * evitable_1h)

    # 2º — Huecos internos (grupos > docentes)
    w_hueco = pesos["hueco"]
    w_hueco_doc = pesos["hueco_docente"]
    for idx_g, grupo in enumerate(sorted(enc_by_grupo.keys())):
        _add_internal_gaps_terms(model, o_occ[grupo], f"gg_{idx_g}", w_hueco, obj_terms)
    for idx_d, docente in enumerate(sorted(enc_by_docente.keys())):
        _add_internal_gaps_terms(model, p_occ[docente], f"gd_{idx_d}", w_hueco_doc, obj_terms)

    # 3º — Balance de carga diario + evitar días vacíos en grupos completos
    w_bal = pesos["balance"]
    w_bal_doc = pesos["balance_docente"]
    if w_bal > 0:
        for idx_g, (grupo, encs_g) in enumerate(sorted(enc_by_grupo.items())):
            total_g = sum(int(e["horas"]) for e in encs_g)
            target_floor = total_g // 5
            target_ceil = (total_g + 4) // 5
            is_full_group = total_g >= 25
            for dia in range(1, 6):
                load_g = sum(o_occ[grupo][dia][h] for h in range(1, 9))
                dev_p = model.NewIntVar(0, 8, f"bgp_{idx_g}_{dia}")
                dev_n = model.NewIntVar(0, 8, f"bgn_{idx_g}_{dia}")
                model.Add(dev_p >= load_g - target_ceil)
                model.Add(dev_n >= target_floor - load_g)
                obj_terms.append(w_bal * (dev_p + dev_n))

                if is_full_group:
                    empty_g = model.NewBoolVar(f"emp_{idx_g}_{dia}")
                    model.Add(empty_g >= 1 - load_g)
                    obj_terms.append((w_bal * 10) * empty_g)

    if w_bal_doc > 0:
        for idx_d, (docente, encs_d) in enumerate(sorted(enc_by_docente.items())):
            total_d = sum(int(e["horas"]) for e in encs_d)
            target_floor = total_d // 5
            target_ceil = (total_d + 4) // 5
            for dia in range(1, 6):
                load_d = sum(p_occ[docente][dia][h] for h in range(1, 9))
                dev_p = model.NewIntVar(0, 8, f"bdp_{idx_d}_{dia}")
                dev_n = model.NewIntVar(0, 8, f"bdn_{idx_d}_{dia}")
                model.Add(dev_p >= load_d - target_ceil)
                model.Add(dev_n >= target_floor - load_d)
                obj_terms.append(w_bal_doc * (dev_p + dev_n))

    if obj_terms:
        model.Minimize(sum(obj_terms))

    # Re-inyectar la solución factible de Fase 1 como hint para Fase 2
    model.ClearHints()
    for key, var in x.items():
        model.AddHint(var, f1_solution[key])

    fase2_limit = float(data.get("time_limit_seconds") or 180)
    solver_f2 = cp_model.CpSolver()
    solver_f2.parameters.max_time_in_seconds = fase2_limit
    solver_f2.parameters.num_search_workers = workers

    tracker = _BestSolutionTracker()
    status_f2 = solver_f2.Solve(model, tracker)

    celdas: list[dict[str, Any]] = []
    if status_f2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for (enc_id, dia, hora), var in sorted(x.items()):
            if solver_f2.Value(var) == 1:
                celdas.append({"encuentro": enc_id, "dia": dia, "hora": hora})
        estado = "OPTIMAL" if status_f2 == cp_model.OPTIMAL else "FEASIBLE"
        if estado == "OPTIMAL":
            gap = 0.0
        else:
            best_obj = float(solver_f2.ObjectiveValue())
            best_bound = float(solver_f2.BestObjectiveBound())
            if best_obj <= 0.0:
                gap = 0.0
            else:
                gap = max(0.0, round((best_obj - best_bound) / best_obj, 6))
    else:
        # Respaldo seguro: usar la solución factible garantizada de Fase 1
        for (enc_id, dia, hora), val in sorted(f1_solution.items()):
            if val == 1:
                celdas.append({"encuentro": enc_id, "dia": dia, "hora": hora})
        estado = "FEASIBLE"
        gap = 1.0

    kpis, violaciones = _calcular_kpis_y_violaciones(encuentros, celdas, effective_slots)
    for enc in encuentros:
        for detail in enc.get("advertencias", []):
            violaciones.append({
                "tipo": "advertencia_acople_asignatura_duplicada",
                "encuentro": str(enc["id"]),
                "grupo": str(enc.get("grupo_acoplado_id") or ""),
                "detalle": str(detail),
            })
    elapsed = round(time.perf_counter() - start_ts, 3)

    return {
        "estado": estado,
        "gap": gap,
        "tiempo_segundos": elapsed,
        "celdas": celdas,
        "kpis": kpis,
        "violaciones_blandas": violaciones,
        "conflictos": [],
    }
