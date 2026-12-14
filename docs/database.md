# Database

The server stores everything in one SQLite file, `mybookmarks.db`, in the data folder (`Storage:DataDirectory`; `/data` in the container). The schema is created and upgraded automatically at startup by EF Core migrations in `src/MyBookmarks.Server/Data/Migrations`.

**Bookmark content is never readable here.** Titles, URLs, notes and tags are encrypted in the browser before upload. The server sees only the record "envelope": IDs, types, versions, sizes and timestamps.

## Entity relationship diagram

```mermaid
erDiagram
    Users ||--|{ UserLogins : "signs in with"
    Users ||--o| AccountKeys : "has"
    Users ||--o{ Collections : "owns"
    Users ||--o{ CollectionMembers : "has access through"
    Collections ||--|{ CollectionMembers : "is shared through"
    Collections ||--o{ SyncRecords : "contains"
    Users ||--o{ Invites : "creates"

    Users {
        guid Id PK "UUIDv7"
        string DisplayName
        string Email "from the first sign-in"
        bool IsAdmin
        bool IsDisabled
        datetime CreatedAt
        datetime LastSeenAt
    }

    UserLogins {
        string Provider PK "Google, GitHub, Microsoft, Facebook, oidc-name"
        string ProviderKey PK "the provider's ID for the person"
        guid UserId FK
        string Email
        datetime AddedAt
    }

    AccountKeys {
        guid UserId PK, FK
        blob KeyBundle "encrypted in the browser: wrapped master key, KDF settings"
        blob PublicKey "for sharing"
        long Version "prevents lost updates between devices"
        datetime UpdatedAt
    }

    Collections {
        guid Id PK "one per tab; chosen by the browser"
        guid OwnerId FK
        long LastSeq "latest change number in this collection"
        datetime CreatedAt
    }

    CollectionMembers {
        guid CollectionId PK, FK
        guid UserId PK, FK
        int Role "0 Viewer, 1 Editor, 2 Owner"
        blob WrappedKey "collection key, encrypted for this account"
        datetime AddedAt
    }

    SyncRecords {
        guid CollectionId PK, FK
        guid Id PK "chosen by the browser"
        string Type "tab, folder, link, placement, tag"
        long Version "1, 2, 3 per record"
        long Seq "change number within the collection"
        bool Deleted "tombstone"
        blob Data "AES-256-GCM ciphertext"
        datetime UpdatedAt
        guid UpdatedBy
    }

    Invites {
        guid Id PK
        blob CodeHash UK "SHA-256 of the invite code"
        string Note
        guid CreatedBy
        datetime CreatedAt
        datetime ExpiresAt
        datetime UsedAt
        guid UsedBy
    }

    AppSettings {
        string Key PK "e.g. RegistrationMode"
        string Value
    }
```

`AppSettings` has no relationships. `Invites.CreatedBy` and `UsedBy` are plain IDs, not foreign keys, so an invite's history survives if its creator or user is deleted.

## Tables

| Table | Purpose | Deleted when |
|---|---|---|
| `Users` | One row per account. One person can have several accounts (personal, District 53, …). | The account is deleted. Cascades to its logins, keys, owned collections and memberships. |
| `UserLogins` | Sign-in identities linked to an account. An account can have several (Google and GitHub). | Removed in Account settings (never the last one), or with the account. |
| `AccountKeys` | The browser-encrypted key bundle and the public key. | With the account. |
| `Collections` | One per tab: the unit of encryption and sharing. | The owner deletes it. Cascades to its records and memberships. |
| `CollectionMembers` | Who can see a collection, their role, and the collection key wrapped for them. | Access removed, or the collection or account is deleted. |
| `SyncRecords` | Encrypted tabs, folders, links, placements and tags. | Only with the collection. Deleting a bookmark keeps a tombstone (`Deleted = true`) so other devices learn about it. |
| `Invites` | One-time invite codes, stored only as hashes. | Revoked before use. |
| `AppSettings` | Settings an admin changes at run time, such as the registration mode. | Never. |

## How sync uses the tables

- Each change to a record increases its `Version` by one and gives it the collection's next `Seq` (`Collections.LastSeq + 1`).
- A browser remembers the highest `Seq` it has seen in each collection and asks for "everything after N". The index on `(CollectionId, Seq)` makes that fast.
- A push says which `Version` it started from. If the server has a newer one, the push is a conflict and the browser merges.
- `Collections.LastSeq` is a concurrency token, so two devices pushing to the same tab at once can't hand out the same `Seq`.

## Dates

SQLite has no native date type, so `DateTimeOffset` values are stored as 64-bit integers (UTC ticks), which sort and compare correctly.

## Backups

The nightly backup (Phase 4) copies the database with SQLite's online backup to n2unit03. The copy holds only ciphertext. The `keys` folder next to the database (the keys that sign session cookies) is backed up with it, so a restore doesn't sign everyone out.
