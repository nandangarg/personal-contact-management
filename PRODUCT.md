# Product

## Register

product

## Users

Individuals managing a large personal contact book (thousands of contacts imported from Google Contacts or added over time) in an authenticated multi-user web app. Each user's contacts, labels, and notes are strictly isolated to their account via Clerk authentication. They want fast lookup, clean classification via labels, and quick inline editing on desktop and mobile.

## Product Purpose

Provide a fast, extensible personal contact workspace backed by Turso (libSQL) and Clerk. Users can search thousands of contacts instantaneously on the client, filter by system or custom labels from an extensible sidebar, create new labels, inspect full contact details (phones, emails, addresses, websites, events, notes), and edit contacts, labels, and notes cleanly.

## Brand Personality

Simple, fast, extensible. Calm, trustworthy, and tool-like — inspired by Apple Contacts' clarity paired with Linear/Raycast's crisp keyboard-friendly responsiveness.

## Anti-references

- Bloated enterprise CRM dashboards with hero metric cards, sales pipelines, and decorative charts.
- Heavy modal workflows for basic edits or label assignment.
- Over-decorated gradients, side-stripe accent borders, and visual clutter that slow down scanning.

## Design Principles

1. **Instant by default:** Load the user's contact index cleanly and filter client-side so searching ~4,000–5,000 contacts feels instantaneous with zero typing lag.
2. **Extensible sidebar shell:** Anchor navigation around a clean, collapsible/extensible left sidebar (views, labels, label creation, future tools/sync modules) that welcomes future features without crowding today's screen.
3. **Direct manipulation over modal friction:** Support inline or slide-over editing of contact details, notes, and label memberships right from the detail workspace.
4. **Earned familiarity and clarity:** Use restrained tinted neutrals, crisp typographic hierarchy, consistent form controls, and clear empty/loading/error states.
5. **Strict user isolation:** Every query and mutation is scoped by authenticated Clerk `userId` (`owner_id`), never leaking data across accounts.

## Accessibility & Inclusion

- Target WCAG AA contrast across surfaces, muted labels, and interactive states.
- Full keyboard support (focus search shortcut `/`, clear focus-visible outlines, keyboard-navigable list/sidebar/forms, Escape to cancel/close).
- Respect `prefers-reduced-motion` and keep state transitions crisp (150–200ms).
