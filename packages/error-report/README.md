# @vpn/error-report

Turns an error into a report that is safe to send to an outside service.

- `describeError(error)` keeps the error type, a short error code, a filtered message, and stack frames cut to file, line, and column. It drops everything else, including causes and custom properties.
- `createErrorSender({ dsn, service })` sends those reports to an Instatus DSN. It leaves the message out unless `sendMessage` is set, because on a VPN server the text could name a peer. It returns `null` when the DSN is empty or not valid, so reporting is off by default. The same error is sent once every 10 minutes, with at most 30 reports an hour.

The message filter removes quoted values, URLs, paths, emails, IP addresses, host names, numbers of 4 digits or more, and any run of 16 or more token characters. It cannot recognise an unquoted plain word, so never put user data in an error message.
