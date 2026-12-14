import { ui, type Common } from "./common";

export const Image = ({ src, ...p }: Common & { src: string }) => (
  <img src={src} draggable={false} {...ui("image", p)} />
);
