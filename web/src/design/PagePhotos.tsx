/** Haqiqiy daftar sahifalari (bulut rejimi): R2'dan vaqtinchalik havolalar */
export function PagePhotos({ urls, className = "" }: { urls: string[]; className?: string }) {
  return (
    <div className={`space-y-2 bg-surface-2 p-2 ${className}`}>
      {urls.map((u, i) => (
        <a key={u} href={u} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-[12px] bg-surface">
          <img src={u} alt={`${i + 1}-sahifa`} loading="lazy" className="h-auto w-full" />
        </a>
      ))}
    </div>
  );
}
