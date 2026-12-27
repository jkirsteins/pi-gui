//! The text of a thread's usage card: who it is billed to and what it cost.

/// One row of the thread's usage card.
#[derive(Debug, Clone, PartialEq)]
pub struct CostRow {
    /// The row label.
    pub label: &'static str,
    /// The row value.
    pub value: String,
}

/// The thread's cost text. A dollar amount shows only for an API key, or when the billing type is
/// absent and the sign-in is not a subscription. `dollars` is the cost the shell already formatted.
#[must_use]
pub fn cost_text(billing: Option<&str>, subscription: bool, dollars: &str) -> String {
    match billing {
        Some("api_key") => dollars.to_owned(),
        Some("plan") => "Included in plan".to_owned(),
        Some("extra_usage") => "Extra usage".to_owned(),
        Some(_) => "Unknown".to_owned(),
        None if subscription => "Subscription".to_owned(),
        None => dollars.to_owned(),
    }
}

/// The usage card rows after the token rows: "Billed to" when billing is known, then "Cost".
#[must_use]
pub fn thread_cost_rows(billing: Option<&str>, subscription: bool, dollars: &str) -> Vec<CostRow> {
    let mut rows = Vec::new();
    if let Some(billing) = billing {
        let billed_to = match billing {
            "plan" => "Plan",
            "extra_usage" => "Extra usage",
            "api_key" => "API key",
            _ => "Unknown until the next reply",
        };
        rows.push(CostRow {
            label: "Billed to",
            value: billed_to.to_owned(),
        });
    }
    rows.push(CostRow {
        label: "Cost",
        value: cost_text(billing, subscription, dollars),
    });
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cost_follows_the_billing_type() {
        assert_eq!(cost_text(Some("plan"), true, "$1.50"), "Included in plan");
        assert_eq!(cost_text(Some("extra_usage"), true, "$1.50"), "Extra usage");
        assert_eq!(cost_text(Some("api_key"), true, "$1.50"), "$1.50");
        assert_eq!(cost_text(Some("unknown"), true, "$1.50"), "Unknown");
        assert_eq!(cost_text(None, true, "$1.50"), "Subscription");
        assert_eq!(cost_text(None, false, "$1.50"), "$1.50");
    }

    #[test]
    fn rows_start_with_billed_to_only_when_billing_is_known() {
        let rows = thread_cost_rows(Some("unknown"), false, "$0.00");
        assert_eq!(rows[0].label, "Billed to");
        assert_eq!(rows[0].value, "Unknown until the next reply");
        assert_eq!(rows[1].label, "Cost");
        assert_eq!(thread_cost_rows(None, true, "$1.50").len(), 1);
    }
}
