import Image from "next/image";
import type { ReactNode } from "react";
import { Egg } from "./eggs";

/** A card with a picture and a short text, instead of the normal content. */
export function Message({
  picture,
  title,
  children,
}: {
  picture: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="card message">
      <div className="picture" aria-hidden="true">
        {picture}
      </div>
      <h1>{title}</h1>
      {children}
    </section>
  );
}

export function Nest({ children }: { children?: ReactNode }) {
  return (
    <div className="nest">
      <Image src="/textures/nest-back.webp" alt="" width={290} height={162} />
      {children}
      <Image src="/textures/nest-front.webp" alt="" width={290} height={162} />
    </div>
  );
}

/** Three hopping eggs, while the data of a page is on its way. */
export function Waiting({ children }: { children: ReactNode }) {
  return (
    <div className="waiting" role="status">
      <Message
        title="Even geduld"
        picture={
          <div className="hopping">
            <Egg index={0} />
            <Egg index={1} />
            <Egg index={2} />
          </div>
        }
      >
        <p>{children}</p>
      </Message>
    </div>
  );
}
