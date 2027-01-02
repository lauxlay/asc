import type { ImportIssue } from "@asc/contracts";

const MAX_SHOWN = 20;

/** Ce qui bloque l'import, puis ce qu'il faut simplement savoir. */
export function ImportMessages({
  issues,
  notices,
}: {
  issues: readonly ImportIssue[];
  notices: readonly ImportIssue[];
}): React.JSX.Element {
  return (
    <>
      {issues.length > 0 && (
        <div className="space-y-2 text-[var(--color-destructive)]">
          <p data-testid="import-issues-title" className="text-sm font-medium">
            {issues.length} problème(s) — rien ne sera importé tant qu'ils subsistent.
          </p>
          <MessageList testId="import-issues" messages={issues} />
        </div>
      )}
      {notices.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{notices.length} point(s) à savoir</p>
          <MessageList testId="import-notices" messages={notices} />
        </div>
      )}
    </>
  );
}

function MessageList({
  testId,
  messages,
}: {
  testId: string;
  messages: readonly ImportIssue[];
}): React.JSX.Element {
  return (
    <>
      <ul data-testid={testId} className="space-y-1 text-sm">
        {messages.slice(0, MAX_SHOWN).map((issue) => (
          <li key={`${issue.lineNumber ?? "fichier"}-${issue.message}`}>
            {issue.lineNumber === null ? "Fichier" : `Ligne ${issue.lineNumber}`} : {issue.message}
          </li>
        ))}
      </ul>
      {messages.length > MAX_SHOWN && (
        <p className="text-sm text-[var(--color-muted-foreground)]">
          … et {messages.length - MAX_SHOWN} autre(s).
        </p>
      )}
    </>
  );
}
