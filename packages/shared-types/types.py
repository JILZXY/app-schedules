"""Tipos compartidos de Python derivados de packages/shared-types/schema.json.

No contiene lógica; sirve como contrato único para solver/validacion.py,
solver/modelo.py y solver/solver.py.
"""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict


SolverSlot = list[int]  # [dia (1..5), hora (1..8)]
SolverEstado = Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE", "ERROR"]


class SolverEncuentroInput(TypedDict):
    id: str
    grupo: str
    asignatura: str
    docente: str
    horas: int
    slots_permitidos: list[SolverSlot]
    es_tutoria: NotRequired[bool]
    grupo_acoplado_id: NotRequired[str | None]


class SolverPesos(TypedDict, total=False):
    bloque_1h: int
    bloque_3h: int
    bloque_4plus: int
    hueco: int
    hueco_docente: int
    balance: int
    balance_docente: int


class SolverPin(TypedDict):
    encuentro: str
    dia: int
    hora: int


class SolverInput(TypedDict):
    encuentros: list[SolverEncuentroInput]
    docentes_disponibilidad: NotRequired[dict[str, list[SolverSlot]]]
    pesos: NotRequired[SolverPesos]
    pins: NotRequired[list[SolverPin]]
    prohibidos: NotRequired[list[SolverPin]]
    fase1_time_limit_seconds: NotRequired[int]
    time_limit_seconds: NotRequired[int]


class SolverCelda(TypedDict):
    encuentro: str
    dia: int
    hora: int


class SolverConflicto(TypedDict):
    tipo: str
    entidad: str
    detalle: str
    requerido: NotRequired[int | None]
    disponible: NotRequired[int | None]
    faltante: NotRequired[int | None]


class SolverKpis(TypedDict):
    pct_bloques_2h: float
    huecos_grupo: float
    huecos_docente: float
    sueltas_evitables: int
    dias_vacios_grupos_completos: int
    total_horas: int


class SolverViolacionBlanda(TypedDict):
    tipo: str
    encuentro: NotRequired[str | None]
    grupo: NotRequired[str | None]
    docente: NotRequired[str | None]
    dia: NotRequired[int | None]
    detalle: str


class SolverOutput(TypedDict):
    estado: SolverEstado
    gap: float
    tiempo_segundos: float
    celdas: list[SolverCelda]
    kpis: SolverKpis | None
    violaciones_blandas: list[SolverViolacionBlanda]
    conflictos: list[SolverConflicto]
