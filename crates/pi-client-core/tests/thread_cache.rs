//! Tests for the thread cache.

use pi_client_core::thread_cache::ThreadCache;

#[test]
fn put_replaces_and_get_and_take_find_entries() {
    let mut cache = ThreadCache::new(3);
    cache.put("a", 1);
    cache.put("b", 2);
    cache.put("a", 3);
    assert_eq!(cache.get("a"), Some(&3));
    assert_eq!(cache.take("b"), Some(2));
    assert_eq!(cache.get("b"), None);
    assert_eq!(cache.take("b"), None);
}

#[test]
fn the_oldest_entry_goes_beyond_capacity() {
    let mut cache = ThreadCache::new(2);
    cache.put("a", 1);
    cache.put("b", 2);
    cache.put("a", 3);
    cache.put("c", 4);
    assert_eq!(cache.get("b"), None);
    assert_eq!(cache.get("a"), Some(&3));
    assert_eq!(cache.get("c"), Some(&4));
}
