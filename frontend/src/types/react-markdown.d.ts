declare module "react-markdown/lib/ast-to-react";
import type { HTMLAttributes, ReactNode } from "react";

export interface CodeProps extends HTMLAttributes<HTMLElement> {
  inline?: boolean;
  node?: unknown;
  className?: string;
  children?: ReactNode;
}
