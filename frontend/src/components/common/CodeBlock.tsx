import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";

type CodeBlockProps = {
  language: string;
  code: string;
};

export default function CodeBlock({ language, code }: CodeBlockProps) {
  return (
    <SyntaxHighlighter
      style={oneDark}
      className="code-block"
      language={language}
      PreTag="div"
    >
      {code}
    </SyntaxHighlighter>
  );
}
