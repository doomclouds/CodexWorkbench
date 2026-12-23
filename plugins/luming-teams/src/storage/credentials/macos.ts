export const macCredentialScript = String.raw`
ObjC.import('Foundation');
ObjC.import('Security');

function constant(name) {
    return ObjC.castRefToObject($[name]);
}

function query(target) {
    const dictionary = $.NSMutableDictionary.alloc.init;
    dictionary.setObjectForKey(constant('kSecClassGenericPassword'), constant('kSecClass'));
    dictionary.setObjectForKey(target, constant('kSecAttrService'));
    dictionary.setObjectForKey('DEEPSEEK_API_KEY', constant('kSecAttrAccount'));
    return dictionary;
}

function found(status) {
    if (status === 0) return true;
    if (status === -25300) return false; // errSecItemNotFound
    throw Error('Keychain operation failed.');
}

function has(target) {
    return found($.SecItemCopyMatching(query(target), null));
}

function read(target) {
    const request = query(target);
    request.setObjectForKey(ObjC.wrap(true), constant('kSecReturnData'));
    const result = Ref();
    if (!found($.SecItemCopyMatching(request, result))) return 'missing';
    const data = ObjC.castRefToObject(result[0]);
    return 'read:' + ObjC.unwrap(data.base64EncodedStringWithOptions(0));
}

function valid(value, data) {
    return typeof value === 'string' && value.length > 0 && !/[^\x21-\x7E]/.test(value)
        && data.length <= 2560;
}

function write(target, data) {
    const value = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
    if (!valid(value, data)) throw Error('Invalid credential.');
    const updates = $.NSMutableDictionary.alloc.init;
    updates.setObjectForKey(data, constant('kSecValueData'));
    const status = $.SecItemUpdate(query(target), updates);
    if (found(status)) return 'saved';
    const item = query(target);
    item.setObjectForKey(data, constant('kSecValueData'));
    const addStatus = $.SecItemAdd(item, null);
    if (addStatus === -25299) { // errSecDuplicateItem: concurrent save
        if (!found($.SecItemUpdate(query(target), updates))) throw Error('Keychain operation failed.');
    } else if (!found(addStatus)) {
        throw Error('Keychain operation failed.');
    }
    return 'saved';
}

function remove(target) {
    return found($.SecItemDelete(query(target))) ? 'deleted' : 'missing';
}

function makeAlert(title, message, action) {
    ObjC.import('AppKit');
    const app = $.NSApplication.sharedApplication;
    app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
    app.activateIgnoringOtherApps(true);
    const alert = $.NSAlert.alloc.init;
    alert.messageText = title;
    alert.informativeText = message;
    alert.addButtonWithTitle(action);
    alert.addButtonWithTitle('Cancel');
    return alert;
}

function promptUpdate(target) {
    const alert = makeAlert('Luming Teams - DeepSeek API Key',
        'Enter a DeepSeek API key. Saving will replace any existing key for this DSH runtime.', 'Save key');
    const field = $.NSSecureTextField.alloc.initWithFrame($.NSMakeRect(0, 0, 320, 24));
    alert.accessoryView = field;
    alert.window.initialFirstResponder = field;
    while (alert.runModal === $.NSAlertFirstButtonReturn) {
        const input = field.stringValue;
        const data = input.dataUsingEncoding($.NSUTF8StringEncoding);
        if (valid(ObjC.unwrap(input), data)) return write(target, data);
        alert.informativeText = 'Enter a non-empty API key using printable ASCII characters (up to 2560 bytes).';
    }
    return 'cancelled';
}

function promptDelete(target) {
    if (!has(target)) return 'missing';
    const alert = makeAlert('Luming Teams - DeepSeek API Key',
        'Delete the saved DeepSeek API key for this DSH runtime?', 'Delete key');
    alert.alertStyle = $.NSAlertStyleWarning;
    alert.buttons.objectAtIndex(0).keyEquivalent = '';
    alert.buttons.objectAtIndex(1).keyEquivalent = '\r';
    return alert.runModal === $.NSAlertFirstButtonReturn ? remove(target) : 'cancelled';
}

function run(argv) {
    const operation = argv[0];
    const target = argv[1];
    switch (operation) {
        case 'has': return has(target) ? 'present' : 'missing';
        case 'read': return read(target);
        case 'write': return write(target, $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile);
        case 'delete': return remove(target);
        case 'promptUpdate': return promptUpdate(target);
        case 'promptDelete': return promptDelete(target);
        default: throw Error('Unknown credential operation.');
    }
}
`;
