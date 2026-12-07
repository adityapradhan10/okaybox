import { describe, expect, it } from "vitest";

import { allowedImage, imageTarget, proxiedImage } from "./images.ts";

describe("proxiedImage", () => {
  it("sends an allowed GitHub image through main", () => {
    const avatar = "https://avatars.githubusercontent.com/u/1?v=4&s=64";
    const proxied = proxiedImage(avatar);
    expect(proxied).toBe(`okaybox-image://github/?url=${encodeURIComponent(avatar)}`);
    expect(imageTarget(proxied ?? "")?.href).toBe(avatar);
  });

  it.each([
    ["another host", "https://example.com/a.png"],
    ["a look-alike host", "https://github.com.evil.example/a.png"],
    ["plain http", "http://github.com/user-attachments/assets/1"],
    ["a login in the address", "https://me:pw@github.com/user-attachments/assets/1"],
    ["a port", "https://github.com:8443/a.png"],
    ["a data address", "data:image/png;base64,AAAA"],
    ["a relative path", "/assets/a.png"],
    ["javascript", "javascript:alert(1)"],
  ])("refuses %s", (_name, address) => {
    expect(proxiedImage(address)).toBeNull();
    expect(allowedImage(address)).toBeNull();
  });
});

describe("imageTarget", () => {
  it.each([
    ["another scheme", "https://github/?url=https%3A%2F%2Fgithub.com%2Fa.png"],
    ["another host", "okaybox-image://other/?url=https%3A%2F%2Fgithub.com%2Fa.png"],
    ["no address", "okaybox-image://github/"],
    ["a refused address", "okaybox-image://github/?url=https%3A%2F%2Fexample.com%2Fa.png"],
    ["not an address", "::"],
  ])("refuses %s", (_name, proxied) => {
    expect(imageTarget(proxied)).toBeNull();
  });
});
