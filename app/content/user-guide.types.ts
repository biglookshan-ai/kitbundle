export type Block = {
  type: string;
  text?: string;
  title?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
};
export type Guide = {
  title: string;
  edition: string;
  intro: string;
  sections: { id: string; title: string; blocks: Block[] }[];
};
