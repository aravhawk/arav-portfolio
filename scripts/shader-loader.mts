/**
 * Keep the annotated GLSL in source, omit its prose from the flight chunk.
 * Limit edits to template tokens, leaving all TypeScript and interpolation
 * expressions alone. Preserve newlines for preprocessor directives and the
 * //# markers that flightSource fills when it specialises a program.
 */
import ts from 'typescript';

export default function shaderLoader(source: string): string {
  const file = ts.createSourceFile('shader.ts', source, ts.ScriptTarget.Latest);
  let out = '';
  let from = 0;
  const visit = (node: ts.Node) => {
    if (ts.isTemplateLiteralToken(node)) {
      const start = node.getStart(file);
      const body = source.slice(start, node.end);
      if (body.includes('\n')) {
        out += source.slice(from, start) + body
          .replace(/\/\/(?!#)[^\n]*(?=\n)/g, '')
          .replace(/[ \t]+/g, ' ')
          .replace(/ *\n[ \n]*/g, '\n');
        from = node.end;
      }
    } else {
      ts.forEachChild(node, visit);
    }
  };
  visit(file);
  return out + source.slice(from);
}
