# Reporting a security issue

The [local setup](README.md#start-on-your-computer) binds the Docker ports to the loopback interface on your computer. If you find a security issue in the app, its installer or its handling of project files, report it privately.

Send sensitive reports through [GitHub private vulnerability reporting](https://github.com/NevoleMarek/studloom/security/advisories/new). If the private form is unavailable, [open an issue](https://github.com/NevoleMarek/studloom/issues/new) asking the maintainer for a private reporting channel. Keep the public request free of vulnerability details.

In the private report, include the commit (`git rev-parse --short HEAD`), the affected setup, what happened, and the minimum steps needed to observe it. Use a synthetic image or small project where possible and remove credentials and personal information. The maintainer can coordinate a fix and disclosure with you in that thread.
