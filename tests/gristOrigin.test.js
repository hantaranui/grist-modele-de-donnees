import { describe, it, expect } from "vitest";
import { detectParentOrigin } from "../src/data/gristOrigin.js";

function fakeWin({ search = "", ancestorOrigins, referrer = "" } = {}) {
  return {
    location: { search, ancestorOrigins },
    document: { referrer }
  };
}

describe("detectParentOrigin", () => {
  it("ignore toujours le paramètre ?gristOrigin= (adresse qui pourrait être piégée)", () => {
    const search = "?gristOrigin=https://pirate.example.com";
    const win = fakeWin({ search, ancestorOrigins: ["https://grist-un.example.com"] });
    expect(detectParentOrigin(win)).toBe("https://grist-un.example.com");
    // Même sans autre source, le paramètre n'est pas utilisé.
    expect(detectParentOrigin(fakeWin({ search }))).toBeNull();
  });

  it("utilise ancestorOrigins en priorité sur document.referrer", () => {
    const win = fakeWin({
      ancestorOrigins: ["https://grist-un.example.com"],
      referrer: "https://autre.example.com/doc"
    });
    expect(detectParentOrigin(win)).toBe("https://grist-un.example.com");
  });

  it("retombe sur document.referrer si ancestorOrigins est absent", () => {
    const win = fakeWin({ referrer: "https://grist-un.example.com/o/docs/abc/Doc" });
    expect(detectParentOrigin(win)).toBe("https://grist-un.example.com");
  });

  it("retombe sur document.referrer si ancestorOrigins est vide", () => {
    const win = fakeWin({ ancestorOrigins: [], referrer: "https://grist-deux.example.com/doc/xyz" });
    expect(detectParentOrigin(win)).toBe("https://grist-deux.example.com");
  });

  it("renvoie null si rien n'est disponible", () => {
    const win = fakeWin();
    expect(detectParentOrigin(win)).toBeNull();
  });

  it("renvoie null si le referrer n'est pas une URL valide", () => {
    const win = fakeWin({ referrer: "pas-une-url" });
    expect(detectParentOrigin(win)).toBeNull();
  });
});
