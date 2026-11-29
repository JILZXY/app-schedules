"""CLI del solver local: lee JSON por stdin, valida y ejecuta modelo.py.

Códigos de salida:
  0 = solución factible u óptima (OPTIMAL | FEASIBLE)
  2 = problema infactible con diagnóstico exacto (INFEASIBLE)
  1 = error de entrada o ejecución (ERROR)
"""

from __future__ import annotations

import json
import sys
from typing import Any

from modelo import resolver_horario
from validacion import prechequear_factibilidad


def run_from_dict(data: dict[str, Any]) -> tuple[dict[str, Any], int]:
    conflictos = prechequear_factibilidad(data)
    if conflictos:
        return (
            {
                "estado": "INFEASIBLE",
                "gap": 0.0,
                "tiempo_segundos": 0.0,
                "celdas": [],
                "kpis": None,
                "violaciones_blandas": [],
                "conflictos": conflictos,
            },
            2,
        )

    result = resolver_horario(data)
    code = 0 if result["estado"] in ("OPTIMAL", "FEASIBLE") else 2
    return result, code


def _configure_utf8_stdio() -> None:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconf = getattr(stream, "reconfigure", None)
        if callable(reconf):
            reconf(encoding="utf-8")


def main() -> int:
    _configure_utf8_stdio()
    args = sys.argv[1:]
    if "--importador" in args:
        sys.argv = [sys.argv[0], *[a for a in args if a != "--importador"]]
        import importador

        return importador.main()
    if "--exportador" in args:
        sys.argv = [sys.argv[0], *[a for a in args if a != "--exportador"]]
        import exportador

        return exportador.main()

    try:
        raw = sys.stdin.read()
        data = json.loads(raw) if raw.strip() else {}
    except Exception as exc:
        err_out = {
            "estado": "ERROR",
            "gap": 0.0,
            "tiempo_segundos": 0.0,
            "celdas": [],
            "kpis": None,
            "violaciones_blandas": [],
            "conflictos": [
                {
                    "tipo": "json_invalido",
                    "entidad": "stdin",
                    "detalle": f"No se pudo parsear el JSON de entrada: {exc}",
                    "requerido": None,
                    "disponible": None,
                    "faltante": None,
                }
            ],
        }
        print(json.dumps(err_out, ensure_ascii=False))
        return 1

    try:
        result, exit_code = run_from_dict(data)
        print(json.dumps(result, ensure_ascii=False))
        return exit_code
    except Exception as exc:
        err_out = {
            "estado": "ERROR",
            "gap": 0.0,
            "tiempo_segundos": 0.0,
            "celdas": [],
            "kpis": None,
            "violaciones_blandas": [],
            "conflictos": [
                {
                    "tipo": "error_interno_solver",
                    "entidad": "solver",
                    "detalle": f"Error inesperado en el solver: {exc}",
                    "requerido": None,
                    "disponible": None,
                    "faltante": None,
                }
            ],
        }
        print(json.dumps(err_out, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
