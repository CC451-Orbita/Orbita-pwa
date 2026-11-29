/**
 * iconos.js — Íconos de Lucide usados en la interfaz.
 *
 * Solo se importan los íconos que aparecen como data-lucide en index.html, para
 * no cargar la colección completa. Al agregar un ícono nuevo, sumarlo aquí.
 */
import {
  createIcons,
  Accessibility, ArrowRight, BookmarkPlus, ChevronDown, Copy, FileEdit, FileText, Hand, LayoutGrid, LayoutList, ListOrdered, LogOut, MessageSquare, Mic, MicOff, Orbit, PanelRightClose, PanelRightOpen, PhoneOff, Plus, RefreshCw, Save, Send, Share2, Sparkles, UserPlus, Video, VideoOff
} from "lucide";

const ICONOS = {
  Accessibility, ArrowRight, BookmarkPlus, ChevronDown, Copy, FileEdit, FileText, Hand, LayoutGrid, LayoutList, ListOrdered, LogOut, MessageSquare, Mic, MicOff, Orbit, PanelRightClose, PanelRightOpen, PhoneOff, Plus, RefreshCw, Save, Send, Share2, Sparkles, UserPlus, Video, VideoOff
};

/** Reemplaza cada <i data-lucide="…"> de la página por su SVG. */
export function dibujarIconos() {
  createIcons({ icons: ICONOS, attrs: { "aria-hidden": "true" } });
}
