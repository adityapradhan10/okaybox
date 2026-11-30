# Security

okaybox runs locally, holds your GitHub token and runs reviewer CLIs against local checkouts.
Issues that matter most to us:

- Code or PR content sent anywhere other than GitHub and the user's own reviewer CLIs
- Command injection through PR data (titles, branch names, file paths) reaching a shell or CLI
  argument
- A reviewer run gaining write access to a checkout, the user's repos or GitHub
- The renderer gaining Node access or the GitHub token
- Anything posted to GitHub without the user approving it

## Reporting

Please report vulnerabilities privately through
[GitHub security advisories](../../security/advisories/new) on this repository rather than in a
public issue. We aim to respond within two days.
