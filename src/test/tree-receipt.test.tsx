import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TreeReceipt } from "@/components/TreeReceipt";
import { makeScan, type Tree } from "@/lib/trees";

const first = makeScan(120, 9, [], []);
const second = makeScan(122, 9, ["borer"], []);
const tree: Tree = {
  id: "LF-0042",
  species: "Neem",
  candidates: [],
  lat: 13.13,
  lng: 77.56,
  zone: "Main Block",
  scans: [first, second],
};

describe("TreeReceipt", () => {
  it("prints the tree number the server issued, for the latest scan by default", () => {
    render(
      <TreeReceipt tree={tree} onClose={vi.fn()} primary={{ label: "Open", onClick: vi.fn() }} />,
    );
    expect(screen.getByTestId("receipt-tree-id").textContent).toBe("LF-0042");
    expect(screen.getByText("Scan 2 of 2")).toBeTruthy();
    expect(screen.getByText("122 cm")).toBeTruthy();
  });

  it("reprints an earlier scan and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <TreeReceipt
        tree={tree}
        scanId={first.id}
        onClose={onClose}
        primary={{ label: "Open", onClick: vi.fn() }}
      />,
    );
    expect(screen.getByText("Scan 1 of 2")).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
