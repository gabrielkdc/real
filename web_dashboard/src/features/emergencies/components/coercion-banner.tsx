interface CoercionBannerProps {
  victims: string[];
}

export function CoercionBanner({ victims }: CoercionBannerProps) {
  return (
    <div
      role="alert"
      className="coercion-banner flex flex-wrap items-center justify-between gap-2 bg-danger px-6 py-3 text-white"
    >
      <p className="text-lg font-extrabold tracking-wide">
        ⚠️ COACCIÓN DETECTADA — ALERTA CONTINUA ACTIVA
      </p>
      <p className="text-sm font-semibold">{victims.join(" · ")}</p>
    </div>
  );
}
