"""Pre-chequeo de factibilidad previo a ejecutar el solver CP-SAT.

Reglas (01-modelo-matematico.md):
  1. Por docente d: sum_t avail[d, t] >= carga(d).
  2. Por encuentro e: |F_e| >= h_e.
  3. Por grupo g: sum_{e de g} h_e <= 40 y |union F_e| >= sum h_e.
  4. Consistencia de pins (slots válidos, dentro de F_e, sin choques).
  5. H11: tutorías entre otras clases del grupo, en el mismo día.
  6. H12: carga y relaciones de acoplamiento posibles y sin ciclos.

Si alguna verificación falla, devuelve los conflictos exactos y NO se ejecuta CP-SAT.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any


def normalize_slot(pair: list[int] | tuple[int, int]) -> tuple[int, int] | None:
    if len(pair) != 2:
        return None
    dia, hora = int(pair[0]), int(pair[1])
    if 1 <= dia <= 5 and 1 <= hora <= 8:
        return (dia, hora)
    return None


def build_prohibidos_map(data: dict[str, Any]) -> dict[str, set[tuple[int, int]]]:
    prohibidos: dict[str, set[tuple[int, int]]] = defaultdict(set)
    for item in data.get("prohibidos") or []:
        enc_id = str(item.get("encuentro", ""))
        slot = normalize_slot((item.get("dia", 0), item.get("hora", 0)))
        if enc_id and slot is not None:
            prohibidos[enc_id].add(slot)
    return prohibidos


def build_effective_slots(data: dict[str, Any]) -> dict[str, set[tuple[int, int]]]:
    prohibidos = build_prohibidos_map(data)
    result: dict[str, set[tuple[int, int]]] = {}
    for enc in data.get("encuentros") or []:
        enc_id = str(enc["id"])
        raw_slots = enc.get("slots_permitidos") or []
        slots: set[tuple[int, int]] = set()
        for pair in raw_slots:
            s = normalize_slot(pair)
            if s is not None:
                slots.add(s)
        slots -= prohibidos.get(enc_id, set())
        result[enc_id] = slots
    return result


def prechequear_factibilidad(data: dict[str, Any]) -> list[dict[str, Any]]:
    conflictos: list[dict[str, Any]] = []
    encuentros = data.get("encuentros") or []

    if not encuentros:
        conflictos.append({
            "tipo": "sin_encuentros",
            "entidad": "carrera",
            "detalle": "No hay encuentros válidos para programar.",
            "requerido": None,
            "disponible": None,
            "faltante": None,
        })
        return conflictos

    effective_slots = build_effective_slots(data)

    docente_carga: dict[str, int] = defaultdict(int)
    docente_union_slots: dict[str, set[tuple[int, int]]] = defaultdict(set)
    grupo_carga: dict[str, int] = defaultdict(int)
    grupo_union_slots: dict[str, set[tuple[int, int]]] = defaultdict(set)
    enc_by_id: dict[str, dict[str, Any]] = {}

    for enc in encuentros:
        enc_id = str(enc["id"])
        grupo = str(enc["grupo"])
        asig = str(enc["asignatura"])
        docente = str(enc["docente"])
        horas = int(enc["horas"])
        enc_by_id[enc_id] = enc

        if horas < 1 or horas > 40:
            conflictos.append({
                "tipo": "horas_invalidas",
                "entidad": enc_id,
                "detalle": f"Encuentro '{enc_id}' ({grupo} · {asig}) tiene horas inválidas ({horas}).",
                "requerido": horas,
                "disponible": None,
                "faltante": None,
            })
            continue

        slots_e = effective_slots.get(enc_id, set())
        if len(slots_e) < horas:
            faltante = horas - len(slots_e)
            conflictos.append({
                "tipo": "encuentro_sin_slots",
                "entidad": enc_id,
                "detalle": (
                    f"Encuentro '{grupo} · {asig}' (docente {docente}) requiere {horas} h "
                    f"pero solo tiene {len(slots_e)} slots permitidos en F_e (faltan {faltante})."
                ),
                "requerido": horas,
                "disponible": len(slots_e),
                "faltante": faltante,
            })

        docente_carga[docente] += horas
        docente_union_slots[docente].update(slots_e)
        grupo_carga[grupo] += horas
        grupo_union_slots[grupo].update(slots_e)

    # H11: cada hora elegida para tutoría debe tener otra clase del mismo
    # grupo antes y después ese día. Este pre-chequeo detecta tutorías sin
    # ninguna hora candidata aunque el resto del grupo sí sea programable.
    for enc in encuentros:
        if not enc.get("es_tutoria", False):
            continue
        enc_id = str(enc["id"])
        grupo = str(enc["grupo"])
        other_ids = [
            str(other["id"])
            for other in encuentros
            if str(other["grupo"]) == grupo and str(other["id"]) != enc_id
        ]
        has_candidate_day = any(
            any(
                d_other == dia and h_other < hora
                for other_id in other_ids
                for d_other, h_other in effective_slots[other_id]
            )
            and any(
                d_other == dia and h_other > hora
                for other_id in other_ids
                for d_other, h_other in effective_slots[other_id]
            )
            for dia, hora in effective_slots[enc_id]
        )
        if not has_candidate_day:
            conflictos.append({
                "tipo": "tutoria_sin_dia_valido",
                "entidad": enc_id,
                "detalle": (
                    f"H11: la tutoría '{enc['asignatura']}' del grupo {grupo} no tiene ningún slot permitido "
                    "con al menos otra clase del grupo antes y otra después ese día."
                ),
                "requerido": 1,
                "disponible": 0,
                "faltante": 1,
            })

    # H12: valida los anfitriones y calcula la carga adicional que ocuparán.
    host_load: dict[str, int] = defaultdict(int)
    edges: dict[str, set[str]] = defaultdict(set)
    enc_by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for enc in encuentros:
        enc_by_group[str(enc["grupo"])].append(enc)
    for enc in encuentros:
        source = str(enc["grupo"])
        host_raw = enc.get("grupo_acoplado_id")
        host = str(host_raw).strip() if host_raw else ""
        if not host:
            continue
        if host == source:
            conflictos.append({
                "tipo": "acople_mismo_grupo",
                "entidad": str(enc["id"]),
                "detalle": f"H12: el grupo anfitrión '{host}' debe ser distinto del grupo de origen '{source}'.",
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
            continue
        edges[source].add(host)
        host_load[host] += int(enc["horas"])
        available = max(0, 40 - grupo_carga.get(host, 0))
        if available < int(enc["horas"]):
            conflictos.append({
                "tipo": "grupo_anfitrion_sin_huecos",
                "entidad": str(enc["id"]),
                "detalle": (
                    f"H12: el grupo anfitrión '{host}' tiene {available} h libres "
                    f"y el encuentro '{enc['asignatura']}' requiere {int(enc['horas'])} h."
                ),
                "requerido": int(enc["horas"]),
                "disponible": available,
                "faltante": int(enc["horas"]) - available,
            })

        duplicate = next((
            own for own in enc_by_group.get(host, [])
            if str(own["asignatura"]).strip().casefold()
            == str(enc["asignatura"]).strip().casefold()
        ), None)
        if duplicate is not None:
            enc.setdefault("advertencias", []).append(
                f"H12: el anfitrión '{host}' ya tiene '{enc['asignatura']}' como encuentro propio; revisa si el acoplamiento es intencional."
            )

    for host, added_hours in sorted(host_load.items()):
        total = grupo_carga.get(host, 0) + added_hours
        if total > 40 and not any(
            c["tipo"] == "grupo_anfitrion_sin_huecos" and c["entidad"] in {
                str(e["id"]) for e in encuentros
                if str(e.get("grupo_acoplado_id") or "").strip() == host
            }
            for c in conflictos
        ):
            conflictos.append({
                "tipo": "grupo_anfitrion_sin_huecos",
                "entidad": host,
                "detalle": (
                    f"H12: el grupo anfitrión '{host}' sumaría {total} h de clases propias y acopladas; "
                    "su límite es 40 h semanales."
                ),
                "requerido": 40,
                "disponible": total,
                "faltante": total - 40,
            })

    # Una ruta de acoplamientos no puede regresar a un grupo ya visitado.
    state: dict[str, int] = {}
    path: list[str] = []
    reported_cycles: set[tuple[str, ...]] = set()

    def visit_group(group: str) -> None:
        state[group] = 1
        path.append(group)
        for host in sorted(edges.get(group, set())):
            if state.get(host) == 1:
                cycle = path[path.index(host):] + [host]
                normalized = tuple(sorted(set(cycle)))
                if normalized not in reported_cycles:
                    reported_cycles.add(normalized)
                    conflictos.append({
                        "tipo": "ciclo_acoplamiento",
                        "entidad": group,
                        "detalle": f"H12: el ciclo de acoplamientos {' → '.join(cycle)} no está permitido.",
                        "requerido": None,
                        "disponible": None,
                        "faltante": None,
                    })
            elif state.get(host, 0) == 0:
                visit_group(host)
        path.pop()
        state[group] = 2

    for group in sorted(set(edges) | {host for hosts in edges.values() for host in hosts}):
        if state.get(group, 0) == 0:
            visit_group(group)

    # 1. Pre-chequeo por docente: suma de disponibilidad >= carga(d)
    docentes_disp_raw: dict[str, list[list[int]]] = data.get("docentes_disponibilidad") or {}
    for docente, carga in sorted(docente_carga.items()):
        if docente in docentes_disp_raw:
            avail_set = {
                s for pair in docentes_disp_raw[docente]
                if (s := normalize_slot(pair)) is not None
            }
        else:
            avail_set = docente_union_slots[docente]

        disp_count = len(avail_set)
        if disp_count < carga:
            faltante = carga - disp_count
            conflictos.append({
                "tipo": "docente_sin_capacidad",
                "entidad": docente,
                "detalle": (
                    f"Docente '{docente}' tiene {carga} h asignadas pero solo "
                    f"{disp_count} slots disponibles (faltan {faltante} h)."
                ),
                "requerido": carga,
                "disponible": disp_count,
                "faltante": faltante,
            })

    # 3. Pre-chequeo por grupo: carga <= 40 y slots unidos suficientes
    for grupo, carga in sorted(grupo_carga.items()):
        if carga > 40:
            conflictos.append({
                "tipo": "grupo_excede_40h",
                "entidad": grupo,
                "detalle": (
                    f"Grupo '{grupo}' suma {carga} h semanales y el máximo semanal es 40 h "
                    f"(sobran {carga - 40} h)."
                ),
                "requerido": 40,
                "disponible": carga,
                "faltante": carga - 40,
            })
        union_count = len(grupo_union_slots[grupo])
        if union_count < carga:
            faltante = carga - union_count
            conflictos.append({
                "tipo": "grupo_sin_slots",
                "entidad": grupo,
                "detalle": (
                    f"Grupo '{grupo}' requiere {carga} h pero la unión de slots disponibles de sus encuentros "
                    f"solo cubre {union_count} slots (faltan {faltante})."
                ),
                "requerido": carga,
                "disponible": union_count,
                "faltante": faltante,
            })

    # 4. Pre-chequeo de pins (slots fijados por el usuario)
    pins_por_enc: dict[str, set[tuple[int, int]]] = defaultdict(set)
    grupo_slot_pin: dict[tuple[str, int, int], str] = {}
    docente_slot_pin: dict[tuple[str, int, int], str] = {}

    for pin in data.get("pins") or []:
        enc_id = str(pin.get("encuentro", ""))
        slot = normalize_slot((pin.get("dia", 0), pin.get("hora", 0)))
        if enc_id not in enc_by_id:
            conflictos.append({
                "tipo": "pin_encuentro_desconocido",
                "entidad": enc_id,
                "detalle": f"Pin apunta a un encuentro inexistente '{enc_id}'.",
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
            continue
        if slot is None:
            conflictos.append({
                "tipo": "pin_slot_invalido",
                "entidad": enc_id,
                "detalle": f"Pin en encuentro '{enc_id}' fuera de rango Lun–Vie / 1–8.",
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
            continue

        if slot not in effective_slots.get(enc_id, set()):
            conflictos.append({
                "tipo": "pin_fuera_de_fe",
                "entidad": enc_id,
                "detalle": (
                    f"Pin en día {slot[0]}, hora {slot[1]} para '{enc_id}' no pertenece a los slots permitidos F_e."
                ),
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
            continue

        pins_por_enc[enc_id].add(slot)
        enc = enc_by_id[enc_id]
        g_key = (str(enc["grupo"]), slot[0], slot[1])
        d_key = (str(enc["docente"]), slot[0], slot[1])

        if g_key in grupo_slot_pin and grupo_slot_pin[g_key] != enc_id:
            conflictos.append({
                "tipo": "pin_choque_grupo",
                "entidad": str(enc["grupo"]),
                "detalle": (
                    f"Choque de pins en grupo '{enc['grupo']}' día {slot[0]} hora {slot[1]} "
                    f"entre '{grupo_slot_pin[g_key]}' y '{enc_id}'."
                ),
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
        else:
            grupo_slot_pin[g_key] = enc_id

        if d_key in docente_slot_pin and docente_slot_pin[d_key] != enc_id:
            conflictos.append({
                "tipo": "pin_choque_docente",
                "entidad": str(enc["docente"]),
                "detalle": (
                    f"Choque de pins en docente '{enc['docente']}' día {slot[0]} hora {slot[1]} "
                    f"entre '{docente_slot_pin[d_key]}' y '{enc_id}'."
                ),
                "requerido": None,
                "disponible": None,
                "faltante": None,
            })
        else:
            docente_slot_pin[d_key] = enc_id

    for enc_id, pin_slots in pins_por_enc.items():
        h_e = int(enc_by_id[enc_id]["horas"])
        if len(pin_slots) > h_e:
            conflictos.append({
                "tipo": "pins_exceden_horas",
                "entidad": enc_id,
                "detalle": (
                    f"Encuentro '{enc_id}' tiene {len(pin_slots)} pins fijados pero requiere {h_e} h."
                ),
                "requerido": h_e,
                "disponible": len(pin_slots),
                "faltante": len(pin_slots) - h_e,
            })

    return conflictos
