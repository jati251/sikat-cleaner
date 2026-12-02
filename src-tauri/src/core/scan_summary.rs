use crate::models::{CategorySummary, CleanItem, ScanSummary};
use std::collections::HashMap;

pub fn empty_summary() -> ScanSummary {
    ScanSummary {
        total_items: 0,
        total_bytes: 0,
        categories: HashMap::new(),
        items: Vec::new(),
    }
}

pub fn build_summary(mut items: Vec<CleanItem>) -> ScanSummary {
    items.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));

    let mut categories: HashMap<String, CategorySummary> = HashMap::new();
    let mut total_bytes: u64 = 0;

    for item in &items {
        total_bytes = total_bytes.saturating_add(item.size_bytes);
        let entry = categories
            .entry(item.category.clone())
            .or_insert_with(|| CategorySummary {
                category: item.category.clone(),
                total_bytes: 0,
                count: 0,
                items: Vec::new(),
            });
        entry.total_bytes = entry.total_bytes.saturating_add(item.size_bytes);
        entry.count += 1;
        entry.items.push(item.clone());
    }

    ScanSummary {
        total_items: items.len(),
        total_bytes,
        categories,
        items,
    }
}
