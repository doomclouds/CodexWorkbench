use super::ActivityState;

#[test]
fn complete_read_is_visible_and_disconnect_runs_once() {
    let state = ActivityState::default();
    assert!(state.register_read("read-1"));
    state.read_finished("read-1");
    assert!(state.wait_for_read("read-1"));
    state.unregister_read("read-1");
    assert!(state.close());
    assert!(!state.close());
    assert!(!state.join());
    assert!(!state.register_read("read-2"));
}

#[test]
fn close_without_activity_does_not_disconnect() {
    let state = ActivityState::default();
    assert!(!state.close());
    assert!(state.closing());
}
