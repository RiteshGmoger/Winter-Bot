// Winter Bot — Official AWS Cedar Policy-as-Code Guardrails
// Evaluated via cedarpy (AWS Cedar Rust FFI) before every winter dispatch & tool action.

// 1. Read-only winter intelligence & planning tools are permitted for any user or desktop session.
permit (
    principal,
    action in [
        WinterBot::Action::"fog_rail_rescue",
        WinterBot::Action::"clear_air_window",
        WinterBot::Action::"list_shelter_stock",
        WinterBot::Action::"shaadi_seating_solve",
        WinterBot::Action::"andaaz_recipe_decode",
        WinterBot::Action::"secret_santa_draw"
    ],
    resource
);

// 2. Verified volunteers and coordinators may claim winter blanket/jacket bundles up to 60 units.
permit (
    principal,
    action == WinterBot::Action::"claim_blanket_bundle",
    resource
)
when {
    (context.role == "volunteer" || context.role == "coordinator") &&
    context.verified == true &&
    context.quantity > 0 &&
    context.quantity <= 60
};

// 3. Only verified shelter coordinators may update urgent night-shelter demand targets.
permit (
    principal,
    action == WinterBot::Action::"update_shelter_target",
    resource
)
when {
    context.role == "coordinator" &&
    context.verified == true
};

// 4. Explicit forbid: anti-hoarding cap (> 60 units in one pickup) or unverified claims are blocked.
forbid (
    principal,
    action == WinterBot::Action::"claim_blanket_bundle",
    resource
)
when {
    context.verified == false || context.quantity > 60
};

// 5. Explicit forbid: destructive ledger wipes are permanently blocked.
forbid (
    principal,
    action == WinterBot::Action::"purge_shelter_ledger",
    resource
);
