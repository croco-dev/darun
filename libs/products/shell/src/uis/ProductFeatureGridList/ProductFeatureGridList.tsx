type ProductFeatureGridListProps = {
  features: {
    id: string;
    name: string;
    summary?: string;
  }[];
};

export const ProductFeatureGridList = ({ features }: ProductFeatureGridListProps) => {
  return (
    <div role="list" className="grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
      {features.map(feature => (
        <div
          role="listitem"
          className="flex w-full items-start gap-3 rounded-xl border border-border bg-background p-3"
          key={feature.id}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
            <h4 className="text-sm font-semibold tracking-tight text-foreground break-keep">{feature.name}</h4>
            {feature.summary && (
              <p className="text-xs leading-relaxed text-muted-foreground break-keep">{feature.summary}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
