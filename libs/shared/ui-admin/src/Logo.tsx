import { Logo as BrandLogo } from '@darun/ui';

type LogoProps = {
  size?: number;
  className?: string;
};

export function Logo({ size = 32, className }: LogoProps) {
  return <BrandLogo size={size} className={className} />;
}
