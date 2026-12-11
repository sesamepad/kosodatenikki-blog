declare module "react-syntax-highlighter" {
  import type {
    ComponentType,
    CSSProperties,
    HTMLAttributes,
    JSX,
    ReactNode,
  } from "react";

  export interface SyntaxHighlighterProps
    extends Omit<HTMLAttributes<HTMLElement>, "style"> {
    language?: string;
    style?: Record<string, CSSProperties> | CSSProperties;
    PreTag?: keyof JSX.IntrinsicElements | ComponentType<Record<string, unknown>>;
    className?: string;
    children?: ReactNode;
  }

  export const Prism: ComponentType<SyntaxHighlighterProps>;
}

declare module "react-syntax-highlighter/*" {
  import type { CSSProperties } from "react";
  const style: Record<string, CSSProperties>;
  export default style;
}
