/// <reference types="webmcp-types" />

interface Navigator {
  /** Where Chrome exposed WebMCP before it moved to the document. */
  readonly modelContext?: WebMCP.ModelContext;
}

declare module '*.css' {}

declare module '*.mp4' {
  const content: string;
  export default content;
}

declare module '*.webm' {
  const content: string;
  export default content;
}
