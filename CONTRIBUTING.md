# Contributing

Thanks for your interest. The project is in early development, so please open an issue to discuss a change before starting work on it.

## Ground rules

- **Security first.** Bookmark content is end-to-end encrypted. Never add code that sends decrypted content, passphrases or keys to the server, to logs or to third parties.
- Keep pull requests small and focused, with tests for new behavior.
- All checks must pass: `dotnet test`, and in `client/`: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- The server treats compiler and analyzer warnings as errors.

## Reporting a security problem

Please don't open a public issue. Use GitHub's private vulnerability reporting on this repository instead.

## License

By contributing, you agree that your contributions are licensed under the [AGPL-3.0](LICENSE).
