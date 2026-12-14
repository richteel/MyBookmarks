import { VaultGate } from "../app/VaultGate";
import { BookmarksApp } from "../bookmarks/BookmarksApp";

export function Home() {
  return (
    <VaultGate>
      <BookmarksApp />
    </VaultGate>
  );
}
