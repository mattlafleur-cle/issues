"use client";

import { Copy, Printer } from "lucide-react";
import { recapToText, type SharedRecap } from "@/domain/projection";
import { announce } from "@/lib/saves";
import { Button } from "./ui/button";

export function RecapTools({ recap }: { recap: SharedRecap }) {
  return (
    <>
      <Button
        onClick={() =>
          navigator.clipboard.writeText(recapToText(recap)).then(
            () => announce("Recap copied. Nothing has been sent."),
            () => announce("The browser blocked copying. Select the recap text and copy it by hand.", "alert"),
          )
        }
      >
        <Copy /> Copy
      </Button>
      <Button onClick={() => window.print()}>
        <Printer /> Print or save PDF
      </Button>
    </>
  );
}
