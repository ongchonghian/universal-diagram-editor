// Starter Archify diagrams for the Markdown editor's Insert menu, one for each kind Archify draws.
// Each starter holds only the fields its kind requires, and every one draws without changes;
// server/archify-render.test.js draws each one with Archify when Archify is installed.
// feedback_links: false leaves Archify's name panel out of the page wherever the block is drawn.
// The editor's own server turns the panel off for every diagram in any case.

export const ARCHIFY_STARTERS = [
    {
        kind: 'architecture',
        label: 'Architecture',
        doc: {
            "schema_version": 1,
            "diagram_type": "architecture",
            "meta": {"title": "Online shop", "output": "online-shop.html", "feedback_links": false},
            "layout": {"mode": "auto"},
            "components": [
                {"id": "shopper", "type": "external", "label": "Shopper"},
                {"id": "web", "type": "frontend", "label": "Web shop"},
                {"id": "api", "type": "backend", "label": "Orders API"},
                {"id": "db", "type": "database", "label": "Orders database"}
            ],
            "connections": [
                {"id": "browse", "from": "shopper", "to": "web", "label": "browse"},
                {"id": "order", "from": "web", "to": "api", "label": "place order"},
                {"id": "save", "from": "api", "to": "db", "label": "save"}
            ]
        }
    },
    {
        kind: 'workflow',
        label: 'Workflow',
        doc: {
            "schema_version": 2,
            "diagram_type": "workflow",
            "meta": {"title": "Order approval", "output": "order-approval.html", "feedback_links": false},
            "lanes": [{"id": "customer", "label": "Customer"}, {"id": "shop", "label": "Shop"}],
            "mainPath": ["submit", "check", "approve"],
            "nodes": [
                {"id": "submit", "lane": "customer", "col": 0, "type": "external", "label": "Submit order"},
                {"id": "check", "lane": "shop", "col": 1, "type": "backend", "label": "Check stock"},
                {"id": "approve", "lane": "shop", "col": 2, "type": "backend", "label": "Approve order"},
                {"id": "notify", "lane": "customer", "col": 2, "type": "external", "label": "Told it is out of stock"}
            ],
            "edges": [
                {"id": "submit-check", "from": "submit", "to": "check"},
                {"id": "check-approve", "from": "check", "to": "approve", "label": "in stock"},
                {"id": "check-notify", "from": "check", "to": "notify", "label": "out of stock"}
            ]
        }
    },
    {
        kind: 'sequence',
        label: 'Sequence',
        doc: {
            "schema_version": 1,
            "diagram_type": "sequence",
            "meta": {"title": "Checkout", "output": "checkout.html", "feedback_links": false},
            "participants": [
                {"id": "shopper", "type": "external", "label": "Shopper"},
                {"id": "shop", "type": "frontend", "label": "Shop"},
                {"id": "payments", "type": "backend", "label": "Payments"}
            ],
            "messages": [
                {"id": "pay", "from": "shopper", "to": "shop", "y": 160, "label": "pay"},
                {"id": "charge", "from": "shop", "to": "payments", "y": 200, "label": "charge card"},
                {"id": "charged", "from": "payments", "to": "shop", "y": 240, "label": "charged"},
                {"id": "receipt", "from": "shop", "to": "shopper", "y": 280, "label": "receipt"}
            ]
        }
    },
    {
        kind: 'dataflow',
        label: 'Data flow',
        doc: {
            "schema_version": 1,
            "diagram_type": "dataflow",
            "meta": {"title": "Sales reporting", "output": "sales-reporting.html", "feedback_links": false},
            "stages": [{"label": "Sources"}, {"label": "Store"}, {"label": "Use"}],
            "nodes": [
                {"id": "orders", "type": "database", "label": "Orders", "stage": 0, "row": 0},
                {"id": "warehouse", "type": "database", "label": "Warehouse", "stage": 1, "row": 0},
                {"id": "report", "type": "frontend", "label": "Sales report", "stage": 2, "row": 0}
            ],
            "flows": [
                {"id": "load", "from": "orders", "to": "warehouse", "label": "nightly load"},
                {"id": "read", "from": "warehouse", "to": "report", "label": "totals"}
            ]
        }
    },
    {
        kind: 'lifecycle',
        label: 'Lifecycle',
        doc: {
            "schema_version": 3,
            "diagram_type": "lifecycle",
            "meta": {"title": "Order lifecycle", "output": "order-lifecycle.html", "feedback_links": false},
            "mainPath": ["placed", "paid", "shipped"],
            "states": [
                {"id": "placed", "type": "start", "label": "Placed"},
                {"id": "paid", "type": "active", "label": "Paid"},
                {"id": "shipped", "type": "success", "label": "Shipped"},
                {"id": "cancelled", "type": "failure", "label": "Cancelled"}
            ],
            "transitions": [
                {"id": "pay", "from": "placed", "to": "paid", "label": "pay"},
                {"id": "ship", "from": "paid", "to": "shipped", "label": "ship"},
                {"id": "cancel", "from": "placed", "to": "cancelled", "label": "cancel"}
            ]
        }
    },
    {
        kind: 'erd',
        label: 'ERD',
        doc: {
            "schema_version": 1,
            "diagram_type": "erd",
            "meta": {"title": "Orders schema", "output": "orders-schema.html", "feedback_links": false},
            "layout": {"mode": "grid"},
            "entities": [
                {"id": "customer", "label": "customer", "row": 0, "col": 0, "attributes": [{"name": "id", "type": "bigint", "key": "pk"}, {"name": "email", "type": "varchar(255)", "key": "uk"}]},
                {"id": "order", "label": "order", "row": 0, "col": 1, "attributes": [{"name": "id", "type": "bigint", "key": "pk"}, {"name": "customer_id", "type": "bigint", "key": "fk", "references": "customer.id"}, {"name": "placed_at", "type": "timestamptz"}]}
            ],
            "relationships": [
                {"id": "customer-orders", "from": "customer", "to": "order", "fromCardinality": "one", "toCardinality": "many", "label": "places"}
            ]
        }
    },
    {
        kind: 'class',
        label: 'Class diagram',
        doc: {
            "schema_version": 1,
            "diagram_type": "class",
            "meta": {"title": "Payment types", "output": "payment-types.html", "feedback_links": false},
            "layout": {"mode": "grid"},
            "types": [
                {"id": "gateway", "label": "PaymentGateway", "kind": "interface", "row": 0, "col": 0, "methods": [{"name": "pay", "parameters": "amount: Money", "returns": "Result", "visibility": "public", "abstract": true}]},
                {"id": "card", "label": "CardGateway", "kind": "class", "row": 1, "col": 0, "methods": [{"name": "pay", "parameters": "amount: Money", "returns": "Result", "visibility": "public"}]}
            ],
            "relationships": [{"id": "card-implements", "from": "card", "to": "gateway", "kind": "realization"}]
        }
    },
    {
        kind: 'tree',
        label: 'Tree',
        doc: {
            "schema_version": 1,
            "diagram_type": "tree",
            "meta": {"title": "Shop features", "output": "shop-features.html", "feedback_links": false},
            "nodes": [
                {"id": "shop", "label": "Online shop"},
                {"id": "catalogue", "label": "Catalogue", "parent": "shop"},
                {"id": "checkout", "label": "Checkout", "parent": "shop"},
                {"id": "payments", "label": "Payments", "parent": "checkout"},
                {"id": "delivery", "label": "Delivery", "parent": "checkout"}
            ]
        }
    },
    {
        kind: 'timeline',
        label: 'Timeline',
        doc: {
            "schema_version": 1,
            "diagram_type": "timeline",
            "meta": {"title": "Release day", "output": "release-day.html", "timezone": "UTC", "evidence": "illustrative", "feedback_links": false},
            "lanes": [{"id": "release", "label": "Release"}, {"id": "support", "label": "Support"}],
            "events": [
                {"id": "deploy", "at": "2027-01-04T09:00:00Z", "title": "Deploy v2.0", "lane": "release", "kind": "change"},
                {"id": "ticket", "at": "2027-01-04T09:40:00Z", "title": "First customer ticket", "lane": "support", "kind": "alert"},
                {"id": "fix", "at": "2027-01-04T11:00:00Z", "title": "Fix released", "lane": "release", "kind": "change"}
            ]
        }
    },
    {
        kind: 'waterfall',
        label: 'Waterfall',
        doc: {
            "schema_version": 1,
            "diagram_type": "waterfall",
            "meta": {"title": "Checkout request", "output": "checkout-timing.html", "unit": "ms", "evidence": "illustrative", "feedback_links": false},
            "spans": [
                {"id": "request", "name": "POST /checkout", "service": "shop-api", "start": 0, "end": 900},
                {"id": "stock", "name": "Check stock", "service": "inventory", "start": 50, "duration": 200, "parent": "request"},
                {"id": "pay", "name": "Charge card", "service": "payments", "start": 300, "duration": 500, "parent": "request"}
            ]
        }
    }
];

/**
 * A starter as a Markdown block. `$0…$0` around the title marks the text selected after
 * inserting; the markers sit inside the JSON string, so the code stays valid once they go.
 */
export const archifyBlock = ({ doc }) => {
    const code = JSON.stringify({ ...doc, meta: { ...doc.meta, title: `$0${doc.meta.title}$0` } }, null, 2);
    return `\`\`\`archify\n${code}\n\`\`\``;
};
