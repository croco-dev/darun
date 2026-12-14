export function ExplorerHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">{title}</h1>
      {description && <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">{description}</p>}
    </div>
  );
}
