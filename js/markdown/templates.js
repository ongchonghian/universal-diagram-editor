// Starter documents for the Markdown notation. Each one shows diagrams written inside the text.

export const MARKDOWN_EXAMPLE = `# Order fulfilment

How an order moves from the shop to the customer's door. Diagrams in this document are written as code blocks, so they stay up to date with the text around them.

> [!NOTE]
> Write a diagram in a code block and name its language, such as \`mermaid\`, \`plantuml\` or \`dot\`. The preview draws the diagram in place of the code.

## The flow

\`\`\`mermaid
flowchart LR
    A[Order received] --> B{In stock?}
    B -- Yes --> C[Pack the order]
    B -- No --> D[Tell the customer]
    C --> E[Ship the order]
\`\`\`

## Who talks to whom

\`\`\`plantuml
@startuml
actor Customer
participant Shop
participant Warehouse
Customer -> Shop: Place order
Shop -> Warehouse: Reserve stock
Warehouse --> Shop: Stock reserved
Shop --> Customer: Order confirmed
@enduml
\`\`\`

## Delivery times

| Service  | Days | Price |
| -------- | ---: | ----: |
| Standard |    3 | £3.95 |
| Next day |    1 | £6.95 |

## Next steps

- [x] Agree the packing checklist
- [ ] Add tracking links to the confirmation email
- [ ] Review the returns process with the warehouse team
`;

export const MARKDOWN_TEMPLATES = [
    {
        id: 'showcase',
        label: 'Document with diagrams',
        icon: 'fa-file-alt',
        description: 'A short design note with a Mermaid flowchart, a PlantUML sequence, a table and a task list',
        code: MARKDOWN_EXAMPLE
    },
    {
        id: 'design-doc',
        label: 'Design document',
        icon: 'fa-drafting-compass',
        description: 'Context, the proposal with an architecture diagram, alternatives and open questions',
        code: `# Design: Notification service

**Author:** Your name · **Status:** Draft · **Last updated:** 8 December 2026

## Context

Each team sends email and text messages its own way. Customers receive duplicate messages, and the support team has no single place to see what was sent.

## Proposal

One notification service accepts every message, removes duplicates and sends each message through the right channel.

\`\`\`mermaid
flowchart TB
    subgraph Callers
        Orders[Orders service]
        Billing[Billing service]
    end
    Orders --> API[Notification API]
    Billing --> API
    API --> Queue[(Message queue)]
    Queue --> Email[Email sender]
    Queue --> SMS[Text message sender]
    API --> Log[(Sent message log)]
\`\`\`

### Sending a message

\`\`\`mermaid
sequenceDiagram
    participant O as Orders service
    participant N as Notification API
    participant Q as Message queue
    O->>N: Send "order shipped"
    N->>N: Check for a duplicate
    N->>Q: Queue the message
    N-->>O: Accepted
\`\`\`

## Alternatives

| Option | Benefit | Cost |
| --- | --- | --- |
| Keep sending from each team | No migration work | Duplicates continue |
| Buy a hosted service | Quick to start | Customer data leaves our systems |
| **Build one service** | One log, one place to fix faults | About six weeks of work |

> [!IMPORTANT]
> The service must never send a message twice for the same event, even when a caller retries.

## Open questions

- [ ] Which team owns the service after launch?
- [ ] How long do we keep the sent message log?
`
    },
    {
        id: 'runbook',
        label: 'Runbook',
        icon: 'fa-life-ring',
        description: 'Steps to diagnose and fix an incident, with a decision tree and a service map',
        code: `# Runbook: Checkout errors

Use this runbook when the checkout error rate alert fires.

> [!WARNING]
> Do not restart the payment service during business hours without telling the payments team first.

## Decide what to check

\`\`\`mermaid
flowchart TD
    Start([Alert fires]) --> Status{Payment provider status page shows a fault?}
    Status -- Yes --> Wait[Post in the incident channel and wait for the provider]
    Status -- No --> Logs{Checkout logs show timeouts?}
    Logs -- Yes --> Scale[Add two checkout instances]
    Logs -- No --> Escalate[Call the on-call engineer]
\`\`\`

## Service map

\`\`\`dot
digraph checkout {
    rankdir=LR;
    node [shape=box, style=rounded, fontname="Helvetica"];
    "Web shop" -> "Checkout service" -> "Payment service" -> "Payment provider";
    "Checkout service" -> "Stock service";
}
\`\`\`

## Steps

1. Open the checkout dashboard and note the time the errors started.
2. Compare that time with the latest deployment.
3. If a deployment matches, roll it back:

   \`\`\`bash
   deploy rollback checkout --to previous
   \`\`\`

4. Post a summary in the incident channel.
`
    },
    {
        id: 'meeting-notes',
        label: 'Meeting notes',
        icon: 'fa-users',
        description: 'Attendees, decisions, actions and a timeline of the work agreed',
        code: `# Meeting notes: Q1 planning

**Date:** 8 December 2026 · **Attendees:** Ana, Ben, Chloe, Dev

## Decisions

1. The mobile app release moves to February.
2. The team pauses work on dark mode until the release ships.

## Timeline agreed

\`\`\`mermaid
gantt
    dateFormat YYYY-MM-DD
    axisFormat %d %b
    section Mobile app
    Finish checkout screens :a1, 2027-01-04, 15d
    Beta with staff         :a2, after a1, 10d
    Release                 :milestone, after a2, 0d
    section Website
    Update help pages       :b1, 2027-01-11, 10d
\`\`\`

## Actions

- [ ] **Ana:** Tell the support team about the new release date
- [ ] **Ben:** Book the beta testers
- [ ] **Chloe:** Draft the release notes
`
    }
];
