import { FormularioLogin } from "./formulario";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error =
    sp.error === "no-autorizado"
      ? "Tu sesión no corresponde a un correo autorizado."
      : sp.error === "enlace"
        ? "El enlace de acceso no es válido o ya expiró. Pide un código nuevo."
        : undefined;
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="card w-full max-w-sm p-6 space-y-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent">Diplomacia Económica</div>
          <h1 className="text-xl font-bold mt-1">CRM de Intereses de Inversión</h1>
        </div>
        <FormularioLogin errorInicial={error} />
      </div>
    </main>
  );
}
