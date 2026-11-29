"""Segmento confirmado del micrófono de una cuenta de la sala."""

from pydantic import BaseModel


class SegmentoVoz(BaseModel):
    id: str
    autor_id: str
    nombre: str
    texto: str
    inicio_ms: int
    fin_ms: int
    timestamp: float
