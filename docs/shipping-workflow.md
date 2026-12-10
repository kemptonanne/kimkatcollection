# Packing and shipping bags

```mermaid
flowchart TD
    A[Enter every item in Current Claims] --> B{Ready to pack?}
    B -->|Hold| C[Keep every item in Current Claims]
    C --> B
    B -->|Yes| D[Mark the bag Ready to Ship]
    D --> E[Open Shipment Portal and pick the bag]
    E --> F[Check the address and pack from the item list]
    F --> G[Mark the bag Shipped when it leaves]
    G --> H[Review the alert if money is still owed]
    H --> I[KimKat → Move Shipped Bags to History]
    I --> J[Bag reopens. Permanent bags keep their customer.]
    K[Mark a repossessed bag REPO] --> L[KimKat → Clear Repo Bags]
    L --> M[History keeps the original amounts. The live bag is cleared.]
```

- Enter one row per item. When a bag is on hold, leave those rows where they are and add new items below them.
- If the packing list says older items need verification, check the original records before packing.
- If someone still owes money, review the balance before confirming the history move. The archived shipment keeps that balance.
- Use the KimKat menu to clear finished bags so the history is saved first.
