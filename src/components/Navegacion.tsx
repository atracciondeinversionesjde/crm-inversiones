"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";

const LINKS = [
  { href: "/semana", nombre: "Mi semana" },
  { href: "/", nombre: "Tablero" },
  { href: "/intereses", nombre: "Intereses" },
  { href: "/captura", nombre: "Capturar" },
  { href: "/notices", nombre: "Notices" },
  { href: "/pde", nombre: "PDE" },
  { href: "/revisar", nombre: "Revisar" },
  { href: "/prioridad", nombre: "Prioridad" },
  { href: "/admin", nombre: "Administración" },
];

export function Navegacion({ nombre, esAdmin, pendientesBandeja }: { nombre: string; esAdmin: boolean; pendientesBandeja: number }) {
  const ruta = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const activo = (href: string) => (href === "/" ? ruta === "/" : ruta.startsWith(href));
  return (
    <header className="bg-surface border-b border-line sticky top-0 z-30">
      <div className="max-w-[1400px] mx-auto px-4 flex items-center gap-4 h-14">
        <Link href="/semana" className="flex flex-col leading-tight shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-accent">Diplomacia Económica</span>
          <span className="font-bold text-[15px]">CRM de Inversiones</span>
        </Link>
        <nav className="flex gap-1 overflow-x-auto flex-1 -mb-px">
          {LINKS.filter((l) => l.href !== "/admin" || esAdmin).map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={clsx(
                "px-3 h-14 inline-flex items-center gap-1.5 text-[13.5px] font-semibold border-b-2 whitespace-nowrap",
                activo(l.href) ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
              )}
            >
              {l.nombre}
              {l.href === "/captura" && pendientesBandeja > 0 && (
                <span className="chip !bg-accent !text-accent-text">{pendientesBandeja}</span>
              )}
            </Link>
          ))}
        </nav>
        <form
          className="hidden md:block shrink-0"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) router.push(`/preguntar?q=${encodeURIComponent(q.trim())}`);
            setQ("");
          }}
        >
          <input
            className="input !w-56 lg:!w-72 !py-1.5"
            placeholder="Pregúntale al CRM…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Preguntar al CRM"
          />
        </form>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/preguntar" className="md:hidden btn btn-sm" aria-label="Preguntar al CRM">?</Link>
          <span className="text-xs text-ink-2 hidden xl:inline">{nombre}</span>
          <form action="/auth/salir" method="post">
            <button className="btn btn-sm">Salir</button>
          </form>
        </div>
      </div>
    </header>
  );
}
