import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../../../node_modules/.pnpm/tiny-emitter@2.1.0/node_modules/tiny-emitter/index.js
var require_tiny_emitter = __commonJS({
  "../../../../node_modules/.pnpm/tiny-emitter@2.1.0/node_modules/tiny-emitter/index.js"(exports, module) {
    function E() {
    }
    E.prototype = {
      on: function(name, callback, ctx) {
        var e = this.e || (this.e = {});
        (e[name] || (e[name] = [])).push({
          fn: callback,
          ctx
        });
        return this;
      },
      once: function(name, callback, ctx) {
        var self = this;
        function listener() {
          self.off(name, listener);
          callback.apply(ctx, arguments);
        }
        ;
        listener._ = callback;
        return this.on(name, listener, ctx);
      },
      emit: function(name) {
        var data = [].slice.call(arguments, 1);
        var evtArr = ((this.e || (this.e = {}))[name] || []).slice();
        var i2 = 0;
        var len = evtArr.length;
        for (i2; i2 < len; i2++) {
          evtArr[i2].fn.apply(evtArr[i2].ctx, data);
        }
        return this;
      },
      off: function(name, callback) {
        var e = this.e || (this.e = {});
        var evts = e[name];
        var liveEvents = [];
        if (evts && callback) {
          for (var i2 = 0, len = evts.length; i2 < len; i2++) {
            if (evts[i2].fn !== callback && evts[i2].fn._ !== callback)
              liveEvents.push(evts[i2]);
          }
        }
        liveEvents.length ? e[name] = liveEvents : delete e[name];
        return this;
      }
    };
    module.exports = E;
    module.exports.TinyEmitter = E;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/number.js
var require_number = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/number.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.invertNumber = invertNumber;
    exports.toNumber = toNumber;
    function toNumber(number3) {
      if (number3 === void 0 || number3 === null) {
        return 0;
      }
      var result;
      if (typeof number3 === "number") {
        result = number3;
      } else if (typeof number3 === "string") {
        result = number3.indexOf(".") > -1 ? parseFloat(number3) : parseInt(number3, 10);
      }
      return result;
    }
    function invertNumber(number3) {
      return -1 * toNumber(number3);
    }
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/error.js
var require_error = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.ERROR_VALUE = exports.ERROR_REF = exports.ERROR_NUM = exports.ERROR_NULL = exports.ERROR_NOT_AVAILABLE = exports.ERROR_NAME = exports.ERROR_DIV_ZERO = exports.ERROR = void 0;
    exports["default"] = error2;
    exports.isValidStrict = isValidStrict;
    var _errors;
    function _defineProperty6(obj, key, value) {
      if (key in obj) {
        Object.defineProperty(obj, key, { value, enumerable: true, configurable: true, writable: true });
      } else {
        obj[key] = value;
      }
      return obj;
    }
    var ERROR = "ERROR";
    exports.ERROR = ERROR;
    var ERROR_DIV_ZERO = "DIV/0";
    exports.ERROR_DIV_ZERO = ERROR_DIV_ZERO;
    var ERROR_NAME = "NAME";
    exports.ERROR_NAME = ERROR_NAME;
    var ERROR_NOT_AVAILABLE = "N/A";
    exports.ERROR_NOT_AVAILABLE = ERROR_NOT_AVAILABLE;
    var ERROR_NULL = "NULL";
    exports.ERROR_NULL = ERROR_NULL;
    var ERROR_NUM = "NUM";
    exports.ERROR_NUM = ERROR_NUM;
    var ERROR_REF = "REF";
    exports.ERROR_REF = ERROR_REF;
    var ERROR_VALUE = "VALUE";
    exports.ERROR_VALUE = ERROR_VALUE;
    var errors = (_errors = {}, _defineProperty6(_errors, ERROR, "#ERROR!"), _defineProperty6(_errors, ERROR_DIV_ZERO, "#DIV/0!"), _defineProperty6(_errors, ERROR_NAME, "#NAME?"), _defineProperty6(_errors, ERROR_NOT_AVAILABLE, "#N/A"), _defineProperty6(_errors, ERROR_NULL, "#NULL!"), _defineProperty6(_errors, ERROR_NUM, "#NUM!"), _defineProperty6(_errors, ERROR_REF, "#REF!"), _defineProperty6(_errors, ERROR_VALUE, "#VALUE!"), _errors);
    function error2(type) {
      var result;
      type = (type + "").replace(/#|!|\?/g, "");
      if (errors[type]) {
        result = errors[type];
      }
      return result ? result : null;
    }
    function isValidStrict(type) {
      var valid = false;
      for (var i2 in errors) {
        if (Object.prototype.hasOwnProperty.call(errors, i2) && errors[i2] === type) {
          valid = true;
          break;
        }
      }
      return valid;
    }
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/add.js
var require_add = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/add.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var _number2 = require_number();
    var _error = require_error();
    var SYMBOL = "+";
    exports.SYMBOL = SYMBOL;
    function func(first) {
      for (var _len = arguments.length, rest = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
        rest[_key - 1] = arguments[_key];
      }
      var result = rest.reduce(function(acc, value) {
        return acc + (0, _number2.toNumber)(value || 0);
      }, (0, _number2.toNumber)(first || 0));
      if (isNaN(result)) {
        throw Error(_error.ERROR_VALUE);
      }
      return result;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/ampersand.js
var require_ampersand = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/ampersand.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = "&";
    exports.SYMBOL = SYMBOL;
    function func() {
      for (var _len = arguments.length, params = new Array(_len), _key = 0; _key < _len; _key++) {
        params[_key] = arguments[_key];
      }
      return params.reduce(function(acc, value) {
        return acc + value.toString();
      }, "");
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/divide.js
var require_divide = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/divide.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var _number2 = require_number();
    var _error = require_error();
    var SYMBOL = "/";
    exports.SYMBOL = SYMBOL;
    function func(first) {
      for (var _len = arguments.length, rest = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
        rest[_key - 1] = arguments[_key];
      }
      var result = rest.reduce(function(acc, value) {
        return acc / (0, _number2.toNumber)(value);
      }, (0, _number2.toNumber)(first));
      if (result === Infinity) {
        return _error.ERROR_DIV_ZERO;
      }
      if (isNaN(result)) {
        return _error.ERROR_VALUE;
      }
      return result;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/equal.js
var require_equal = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = "=";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 === exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/error.js
var require_error2 = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/error.js"(exports) {
    exports.nil = new Error("#NULL!");
    exports.div0 = new Error("#DIV/0!");
    exports.value = new Error("#VALUE!");
    exports.ref = new Error("#REF!");
    exports.name = new Error("#NAME?");
    exports.num = new Error("#NUM!");
    exports.na = new Error("#N/A");
    exports.error = new Error("#ERROR!");
    exports.data = new Error("#GETTING_DATA");
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/common.js
var require_common = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/common.js"(exports) {
    var error2 = require_error2();
    exports.flattenShallow = function(array2) {
      if (!array2 || !array2.reduce) {
        return array2;
      }
      return array2.reduce(function(a, b) {
        var aIsArray = Array.isArray(a);
        var bIsArray = Array.isArray(b);
        if (aIsArray && bIsArray) {
          return a.concat(b);
        }
        if (aIsArray) {
          a.push(b);
          return a;
        }
        if (bIsArray) {
          return [a].concat(b);
        }
        return [a, b];
      });
    };
    exports.isFlat = function(array2) {
      if (!array2) {
        return false;
      }
      for (var i2 = 0; i2 < array2.length; ++i2) {
        if (Array.isArray(array2[i2])) {
          return false;
        }
      }
      return true;
    };
    exports.flatten = function() {
      var result = exports.argsToArray.apply(null, arguments);
      while (!exports.isFlat(result)) {
        result = exports.flattenShallow(result);
      }
      return result;
    };
    exports.argsToArray = function(args) {
      var result = [];
      exports.arrayEach(args, function(value) {
        result.push(value);
      });
      return result;
    };
    exports.numbers = function() {
      var possibleNumbers = this.flatten.apply(null, arguments);
      return possibleNumbers.filter(function(el) {
        return typeof el === "number";
      });
    };
    exports.cleanFloat = function(number3) {
      var power = 1e14;
      return Math.round(number3 * power) / power;
    };
    exports.parseBool = function(bool) {
      if (typeof bool === "boolean") {
        return bool;
      }
      if (bool instanceof Error) {
        return bool;
      }
      if (typeof bool === "number") {
        return bool !== 0;
      }
      if (typeof bool === "string") {
        var up = bool.toUpperCase();
        if (up === "TRUE") {
          return true;
        }
        if (up === "FALSE") {
          return false;
        }
      }
      if (bool instanceof Date && !isNaN(bool)) {
        return true;
      }
      return error2.value;
    };
    exports.parseNumber = function(string3) {
      if (string3 instanceof Error) {
        return string3;
      }
      if (string3 === void 0 || string3 === null || string3 === "") {
        return 0;
      }
      if (typeof string3 === "boolean") {
        string3 = +string3;
      }
      if (!isNaN(string3)) {
        return parseFloat(string3);
      }
      return error2.value;
    };
    exports.parseString = function(string3) {
      if (string3 instanceof Error) {
        return string3;
      }
      if (string3 === void 0 || string3 === null) {
        return "";
      }
      return string3.toString();
    };
    exports.parseNumberArray = function(arr) {
      var len;
      if (!arr || (len = arr.length) === 0) {
        return error2.value;
      }
      var parsed;
      while (len--) {
        if (arr[len] instanceof Error) {
          return arr[len];
        }
        parsed = exports.parseNumber(arr[len]);
        if (parsed instanceof Error) {
          return parsed;
        }
        arr[len] = parsed;
      }
      return arr;
    };
    exports.parseMatrix = function(matrix) {
      var n;
      if (!matrix || (n = matrix.length) === 0) {
        return error2.value;
      }
      var pnarr;
      for (var i2 = 0; i2 < matrix.length; i2++) {
        pnarr = exports.parseNumberArray(matrix[i2]);
        matrix[i2] = pnarr;
        if (pnarr instanceof Error) {
          return pnarr;
        }
      }
      return matrix;
    };
    function serialNumberToDate(serial) {
      if (serial < 60) {
        serial += 1;
      }
      var utc_days = Math.floor(serial - 25569);
      var utc_value = utc_days * 86400;
      var date_info = new Date(utc_value * 1e3);
      var fractional_day = serial - Math.floor(serial) + 1e-7;
      var total_seconds = Math.floor(86400 * fractional_day);
      var seconds = total_seconds % 60;
      total_seconds -= seconds;
      var hours = Math.floor(total_seconds / (60 * 60));
      var minutes = Math.floor(total_seconds / 60) % 60;
      var days = date_info.getDate();
      var month = date_info.getMonth();
      if (serial >= 60 && serial < 61) {
        var days = 29;
        var month = 1;
      }
      return new Date(date_info.getFullYear(), month, days, hours, minutes, seconds);
    }
    exports.parseDate = function(date2) {
      if (!isNaN(date2)) {
        if (date2 instanceof Date) {
          return new Date(date2);
        }
        var d = parseFloat(date2);
        if (d < 0 || d >= 2958466) {
          return error2.num;
        }
        return serialNumberToDate(d);
      }
      if (typeof date2 === "string") {
        date2 = new Date(date2);
        if (!isNaN(date2)) {
          return date2;
        }
      }
      return error2.value;
    };
    exports.parseDateArray = function(arr) {
      var len = arr.length;
      var parsed;
      while (len--) {
        parsed = this.parseDate(arr[len]);
        if (parsed === error2.value) {
          return parsed;
        }
        arr[len] = parsed;
      }
      return arr;
    };
    exports.anyError = function() {
      for (var n = 0; n < arguments.length; n++) {
        if (arguments[n] instanceof Error) {
          return arguments[n];
        }
      }
      return void 0;
    };
    exports.isDefined = function(arg) {
      return arg !== void 0 && arg !== null;
    };
    exports.anyIsError = function() {
      var n = arguments.length;
      while (n--) {
        if (arguments[n] instanceof Error) {
          return true;
        }
      }
      return false;
    };
    exports.anyIsString = function() {
      var n = arguments.length;
      while (n--) {
        if (typeof arguments[n] === "string") {
          return true;
        }
      }
      return false;
    };
    exports.arrayValuesToNumbers = function(arr) {
      var n = arr.length;
      var el;
      while (n--) {
        el = arr[n];
        if (typeof el === "number") {
          continue;
        }
        if (el === true) {
          arr[n] = 1;
          continue;
        }
        if (el === false) {
          arr[n] = 0;
          continue;
        }
        if (typeof el === "string") {
          var number3 = this.parseNumber(el);
          if (number3 instanceof Error) {
            arr[n] = 0;
          } else {
            arr[n] = number3;
          }
        }
      }
      return arr;
    };
    exports.rest = function(array2, idx) {
      idx = idx || 1;
      if (!array2 || typeof array2.slice !== "function") {
        return array2;
      }
      return array2.slice(idx);
    };
    exports.initial = function(array2, idx) {
      idx = idx || 1;
      if (!array2 || typeof array2.slice !== "function") {
        return array2;
      }
      return array2.slice(0, array2.length - idx);
    };
    exports.arrayEach = function(array2, iteratee) {
      var index = -1, length = array2.length;
      while (++index < length) {
        if (iteratee(array2[index], index, array2) === false) {
          break;
        }
      }
      return array2;
    };
    exports.transpose = function(matrix) {
      if (!matrix) {
        return error2.value;
      }
      return matrix[0].map(function(col, i2) {
        return matrix.map(function(row) {
          return row[i2];
        });
      });
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/text.js
var require_text = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/text.js"(exports) {
    var utils = require_common();
    var error2 = require_error2();
    exports.ASC = function() {
      throw new Error("ASC is not implemented");
    };
    exports.BAHTTEXT = function() {
      throw new Error("BAHTTEXT is not implemented");
    };
    exports.CHAR = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 === 0) {
        return error2.value;
      }
      if (number3 instanceof Error) {
        return number3;
      }
      return String.fromCharCode(number3);
    };
    exports.CLEAN = function(text) {
      if (utils.anyIsError(text)) {
        return text;
      }
      text = text || "";
      var re = /[\0-\x1F]/g;
      return text.replace(re, "");
    };
    exports.CODE = function(text) {
      if (utils.anyIsError(text)) {
        return text;
      }
      text = text || "";
      var result = text.charCodeAt(0);
      if (isNaN(result)) {
        result = error2.value;
      }
      return result;
    };
    exports.CONCATENATE = function() {
      var args = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, args);
      if (someError) {
        return someError;
      }
      var trueFound = 0;
      while ((trueFound = args.indexOf(true)) > -1) {
        args[trueFound] = "TRUE";
      }
      var falseFound = 0;
      while ((falseFound = args.indexOf(false)) > -1) {
        args[falseFound] = "FALSE";
      }
      return args.join("");
    };
    exports.CONCAT = exports.CONCATENATE;
    exports.DBCS = function() {
      throw new Error("DBCS is not implemented");
    };
    exports.DOLLAR = function() {
      throw new Error("DOLLAR is not implemented");
    };
    exports.EXACT = function(text1, text2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      var someError = utils.anyError(text1, text2);
      if (someError) {
        return someError;
      }
      text1 = utils.parseString(text1);
      text2 = utils.parseString(text2);
      return text1 === text2;
    };
    exports.FIND = function(find_text, within_text, position) {
      if (arguments.length < 2) {
        return error2.na;
      }
      find_text = utils.parseString(find_text);
      within_text = utils.parseString(within_text);
      position = position === void 0 ? 0 : position;
      var found_index = within_text.indexOf(find_text, position - 1);
      if (found_index === -1) {
        return error2.value;
      }
      return found_index + 1;
    };
    exports.FIXED = function() {
      throw new Error("FIXED is not implemented");
    };
    exports.HTML2TEXT = function(value) {
      if (utils.anyIsError(value)) {
        return value;
      }
      var result = "";
      if (value) {
        if (value instanceof Array) {
          value.forEach(function(line) {
            if (result !== "") {
              result += "\n";
            }
            result += line.replace(/<(?:.|\n)*?>/gm, "");
          });
        } else {
          result = value.replace(/<(?:.|\n)*?>/gm, "");
        }
      }
      return result;
    };
    exports.LEFT = function(text, number3) {
      var someError = utils.anyError(text, number3);
      if (someError) {
        return someError;
      }
      text = utils.parseString(text);
      number3 = number3 === void 0 ? 1 : number3;
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error || typeof text !== "string") {
        return error2.value;
      }
      return text.substring(0, number3);
    };
    exports.LEN = function(text) {
      if (arguments.length === 0) {
        return error2.error;
      }
      if (text instanceof Error) {
        return text;
      }
      if (Array.isArray(text)) {
        return error2.value;
      }
      var textAsString = utils.parseString(text);
      return textAsString.length;
    };
    exports.LOWER = function(text) {
      if (arguments.length !== 1) {
        return error2.value;
      }
      text = utils.parseString(text);
      if (utils.anyIsError(text)) {
        return text;
      }
      return text.toLowerCase();
    };
    exports.MID = function(text, start, number3) {
      if (start === void 0 || start === null) {
        return error2.value;
      }
      start = utils.parseNumber(start);
      number3 = utils.parseNumber(number3);
      if (utils.anyIsError(start, number3) || typeof text !== "string") {
        return number3;
      }
      var begin = start - 1;
      var end = begin + number3;
      return text.substring(begin, end);
    };
    exports.NUMBERVALUE = function(text, decimal_separator, group_separator) {
      decimal_separator = typeof decimal_separator === "undefined" ? "." : decimal_separator;
      group_separator = typeof group_separator === "undefined" ? "," : group_separator;
      return Number(text.replace(decimal_separator, ".").replace(group_separator, ""));
    };
    exports.PRONETIC = function() {
      throw new Error("PRONETIC is not implemented");
    };
    exports.PROPER = function(text) {
      if (utils.anyIsError(text)) {
        return text;
      }
      if (isNaN(text) && typeof text === "number") {
        return error2.value;
      }
      text = utils.parseString(text);
      return text.replace(/\w\S*/g, function(txt) {
        return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
      });
    };
    exports.REGEXEXTRACT = function(text, regular_expression) {
      if (arguments.length < 2) {
        return error2.na;
      }
      var match = text.match(new RegExp(regular_expression));
      return match ? match[match.length > 1 ? match.length - 1 : 0] : null;
    };
    exports.REGEXMATCH = function(text, regular_expression, full) {
      if (arguments.length < 2) {
        return error2.na;
      }
      var match = text.match(new RegExp(regular_expression));
      return full ? match : !!match;
    };
    exports.REGEXREPLACE = function(text, regular_expression, replacement) {
      if (arguments.length < 3) {
        return error2.na;
      }
      return text.replace(new RegExp(regular_expression), replacement);
    };
    exports.REPLACE = function(text, position, length, new_text) {
      position = utils.parseNumber(position);
      length = utils.parseNumber(length);
      if (utils.anyIsError(position, length) || typeof text !== "string" || typeof new_text !== "string") {
        return error2.value;
      }
      return text.substr(0, position - 1) + new_text + text.substr(position - 1 + length);
    };
    exports.REPT = function(text, number3) {
      var someError = utils.anyError(text, number3);
      if (someError) {
        return someError;
      }
      text = utils.parseString(text);
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return new Array(number3 + 1).join(text);
    };
    exports.RIGHT = function(text, number3) {
      var someError = utils.anyError(text, number3);
      if (someError) {
        return someError;
      }
      text = utils.parseString(text);
      number3 = number3 === void 0 ? 1 : number3;
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return text.substring(text.length - number3);
    };
    exports.SEARCH = function(find_text, within_text, position) {
      var foundAt;
      if (typeof find_text !== "string" || typeof within_text !== "string") {
        return error2.value;
      }
      position = position === void 0 ? 0 : position;
      foundAt = within_text.toLowerCase().indexOf(find_text.toLowerCase(), position - 1) + 1;
      return foundAt === 0 ? error2.value : foundAt;
    };
    exports.SPLIT = function(text, separator) {
      return text.split(separator);
    };
    exports.SUBSTITUTE = function(text, old_text, new_text, occurrence) {
      if (arguments.length < 3) {
        return error2.na;
      }
      if (!text || !old_text) {
        return text;
      } else if (occurrence === void 0) {
        return text.split(old_text).join(new_text);
      } else {
        occurrence = Math.floor(Number(occurrence));
        if (Number.isNaN(occurrence) || occurrence <= 0) {
          return error2.value;
        }
        var index = 0;
        var i2 = 0;
        while (index > -1 && text.indexOf(old_text, index) > -1) {
          index = text.indexOf(old_text, index + 1);
          i2++;
          if (index > -1 && i2 === occurrence) {
            return text.substring(0, index) + new_text + text.substring(index + old_text.length);
          }
        }
        return text;
      }
    };
    exports.T = function(value) {
      if (value instanceof Error) {
        return value;
      }
      return typeof value === "string" ? value : "";
    };
    exports.TEXT = function() {
      throw new Error("TEXT is not implemented");
    };
    exports.TRIM = function(text) {
      text = utils.parseString(text);
      if (text instanceof Error) {
        return text;
      }
      return text.replace(/\s+/g, " ").trim();
    };
    exports.UNICHAR = exports.CHAR;
    exports.UNICODE = exports.CODE;
    exports.UPPER = function(text) {
      text = utils.parseString(text);
      if (text instanceof Error) {
        return text;
      }
      return text.toUpperCase();
    };
    exports.VALUE = function(num) {
      var anyError = utils.anyError(num);
      if (anyError) {
        return anyError;
      }
      if (typeof num !== "string") {
        return error2.value;
      }
      var isPercent = /(%)$/.test(num) || /^(%)/.test(num);
      num = num.replace(/^[^0-9-]{0,3}/, "");
      num = num.replace(/[^0-9]{0,3}$/, "");
      num = num.replace(/[\ ,]/g, "");
      if (num === "") {
        return error2.value;
      }
      var output = Number(num);
      if (isNaN(output)) {
        return error2.value;
      }
      output = output || 0;
      if (isPercent) {
        output = output * 0.01;
      }
      return output;
    };
  }
});

// ../../../../node_modules/.pnpm/jstat@1.9.6/node_modules/jstat/dist/jstat.js
var require_jstat = __commonJS({
  "../../../../node_modules/.pnpm/jstat@1.9.6/node_modules/jstat/dist/jstat.js"(exports, module) {
    (function(window, factory) {
      if (typeof exports === "object") {
        module.exports = factory();
      } else if (typeof define === "function" && define.amd) {
        define(factory);
      } else {
        window.jStat = factory();
      }
    })(exports, function() {
      var jStat = (function(Math2, undefined2) {
        var concat = Array.prototype.concat;
        var slice = Array.prototype.slice;
        var toString = Object.prototype.toString;
        function calcRdx(n, m) {
          var val = n > m ? n : m;
          return Math2.pow(
            10,
            17 - ~~(Math2.log(val > 0 ? val : -val) * Math2.LOG10E)
          );
        }
        var isArray = Array.isArray || function isArray2(arg) {
          return toString.call(arg) === "[object Array]";
        };
        function isFunction(arg) {
          return toString.call(arg) === "[object Function]";
        }
        function isNumber(num) {
          return typeof num === "number" ? num - num === 0 : false;
        }
        function toVector(arr) {
          return concat.apply([], arr);
        }
        function jStat2() {
          return new jStat2._init(arguments);
        }
        jStat2.fn = jStat2.prototype;
        jStat2._init = function _init(args) {
          if (isArray(args[0])) {
            if (isArray(args[0][0])) {
              if (isFunction(args[1]))
                args[0] = jStat2.map(args[0], args[1]);
              for (var i2 = 0; i2 < args[0].length; i2++)
                this[i2] = args[0][i2];
              this.length = args[0].length;
            } else {
              this[0] = isFunction(args[1]) ? jStat2.map(args[0], args[1]) : args[0];
              this.length = 1;
            }
          } else if (isNumber(args[0])) {
            this[0] = jStat2.seq.apply(null, args);
            this.length = 1;
          } else if (args[0] instanceof jStat2) {
            return jStat2(args[0].toArray());
          } else {
            this[0] = [];
            this.length = 1;
          }
          return this;
        };
        jStat2._init.prototype = jStat2.prototype;
        jStat2._init.constructor = jStat2;
        jStat2.utils = {
          calcRdx,
          isArray,
          isFunction,
          isNumber,
          toVector
        };
        jStat2._random_fn = Math2.random;
        jStat2.setRandom = function setRandom(fn) {
          if (typeof fn !== "function")
            throw new TypeError("fn is not a function");
          jStat2._random_fn = fn;
        };
        jStat2.extend = function extend2(obj) {
          var i2, j;
          if (arguments.length === 1) {
            for (j in obj)
              jStat2[j] = obj[j];
            return this;
          }
          for (i2 = 1; i2 < arguments.length; i2++) {
            for (j in arguments[i2])
              obj[j] = arguments[i2][j];
          }
          return obj;
        };
        jStat2.rows = function rows(arr) {
          return arr.length || 1;
        };
        jStat2.cols = function cols(arr) {
          return arr[0].length || 1;
        };
        jStat2.dimensions = function dimensions(arr) {
          return {
            rows: jStat2.rows(arr),
            cols: jStat2.cols(arr)
          };
        };
        jStat2.row = function row(arr, index) {
          if (isArray(index)) {
            return index.map(function(i2) {
              return jStat2.row(arr, i2);
            });
          }
          return arr[index];
        };
        jStat2.rowa = function rowa(arr, i2) {
          return jStat2.row(arr, i2);
        };
        jStat2.col = function col(arr, index) {
          if (isArray(index)) {
            var submat = jStat2.arange(arr.length).map(function() {
              return new Array(index.length);
            });
            index.forEach(function(ind, i3) {
              jStat2.arange(arr.length).forEach(function(j) {
                submat[j][i3] = arr[j][ind];
              });
            });
            return submat;
          }
          var column = new Array(arr.length);
          for (var i2 = 0; i2 < arr.length; i2++)
            column[i2] = [arr[i2][index]];
          return column;
        };
        jStat2.cola = function cola(arr, i2) {
          return jStat2.col(arr, i2).map(function(a) {
            return a[0];
          });
        };
        jStat2.diag = function diag(arr) {
          var nrow = jStat2.rows(arr);
          var res = new Array(nrow);
          for (var row = 0; row < nrow; row++)
            res[row] = [arr[row][row]];
          return res;
        };
        jStat2.antidiag = function antidiag(arr) {
          var nrow = jStat2.rows(arr) - 1;
          var res = new Array(nrow);
          for (var i2 = 0; nrow >= 0; nrow--, i2++)
            res[i2] = [arr[i2][nrow]];
          return res;
        };
        jStat2.transpose = function transpose(arr) {
          var obj = [];
          var objArr, rows, cols, j, i2;
          if (!isArray(arr[0]))
            arr = [arr];
          rows = arr.length;
          cols = arr[0].length;
          for (i2 = 0; i2 < cols; i2++) {
            objArr = new Array(rows);
            for (j = 0; j < rows; j++)
              objArr[j] = arr[j][i2];
            obj.push(objArr);
          }
          return obj.length === 1 ? obj[0] : obj;
        };
        jStat2.map = function map(arr, func, toAlter) {
          var row, nrow, ncol, res, col;
          if (!isArray(arr[0]))
            arr = [arr];
          nrow = arr.length;
          ncol = arr[0].length;
          res = toAlter ? arr : new Array(nrow);
          for (row = 0; row < nrow; row++) {
            if (!res[row])
              res[row] = new Array(ncol);
            for (col = 0; col < ncol; col++)
              res[row][col] = func(arr[row][col], row, col);
          }
          return res.length === 1 ? res[0] : res;
        };
        jStat2.cumreduce = function cumreduce(arr, func, toAlter) {
          var row, nrow, ncol, res, col;
          if (!isArray(arr[0]))
            arr = [arr];
          nrow = arr.length;
          ncol = arr[0].length;
          res = toAlter ? arr : new Array(nrow);
          for (row = 0; row < nrow; row++) {
            if (!res[row])
              res[row] = new Array(ncol);
            if (ncol > 0)
              res[row][0] = arr[row][0];
            for (col = 1; col < ncol; col++)
              res[row][col] = func(res[row][col - 1], arr[row][col]);
          }
          return res.length === 1 ? res[0] : res;
        };
        jStat2.alter = function alter(arr, func) {
          return jStat2.map(arr, func, true);
        };
        jStat2.create = function create(rows, cols, func) {
          var res = new Array(rows);
          var i2, j;
          if (isFunction(cols)) {
            func = cols;
            cols = rows;
          }
          for (i2 = 0; i2 < rows; i2++) {
            res[i2] = new Array(cols);
            for (j = 0; j < cols; j++)
              res[i2][j] = func(i2, j);
          }
          return res;
        };
        function retZero() {
          return 0;
        }
        jStat2.zeros = function zeros(rows, cols) {
          if (!isNumber(cols))
            cols = rows;
          return jStat2.create(rows, cols, retZero);
        };
        function retOne() {
          return 1;
        }
        jStat2.ones = function ones(rows, cols) {
          if (!isNumber(cols))
            cols = rows;
          return jStat2.create(rows, cols, retOne);
        };
        jStat2.rand = function rand(rows, cols) {
          if (!isNumber(cols))
            cols = rows;
          return jStat2.create(rows, cols, jStat2._random_fn);
        };
        function retIdent(i2, j) {
          return i2 === j ? 1 : 0;
        }
        jStat2.identity = function identity(rows, cols) {
          if (!isNumber(cols))
            cols = rows;
          return jStat2.create(rows, cols, retIdent);
        };
        jStat2.symmetric = function symmetric(arr) {
          var size = arr.length;
          var row, col;
          if (arr.length !== arr[0].length)
            return false;
          for (row = 0; row < size; row++) {
            for (col = 0; col < size; col++)
              if (arr[col][row] !== arr[row][col])
                return false;
          }
          return true;
        };
        jStat2.clear = function clear(arr) {
          return jStat2.alter(arr, retZero);
        };
        jStat2.seq = function seq(min, max, length, func) {
          if (!isFunction(func))
            func = false;
          var arr = [];
          var hival = calcRdx(min, max);
          var step = (max * hival - min * hival) / ((length - 1) * hival);
          var current = min;
          var cnt;
          for (cnt = 0; current <= max && cnt < length; cnt++, current = (min * hival + step * hival * cnt) / hival) {
            arr.push(func ? func(current, cnt) : current);
          }
          return arr;
        };
        jStat2.arange = function arange(start, end, step) {
          var rl = [];
          var i2;
          step = step || 1;
          if (end === undefined2) {
            end = start;
            start = 0;
          }
          if (start === end || step === 0) {
            return [];
          }
          if (start < end && step < 0) {
            return [];
          }
          if (start > end && step > 0) {
            return [];
          }
          if (step > 0) {
            for (i2 = start; i2 < end; i2 += step) {
              rl.push(i2);
            }
          } else {
            for (i2 = start; i2 > end; i2 += step) {
              rl.push(i2);
            }
          }
          return rl;
        };
        jStat2.slice = /* @__PURE__ */ (function() {
          function _slice(list, start, end, step) {
            var i2;
            var rl = [];
            var length = list.length;
            if (start === undefined2 && end === undefined2 && step === undefined2) {
              return jStat2.copy(list);
            }
            start = start || 0;
            end = end || list.length;
            start = start >= 0 ? start : length + start;
            end = end >= 0 ? end : length + end;
            step = step || 1;
            if (start === end || step === 0) {
              return [];
            }
            if (start < end && step < 0) {
              return [];
            }
            if (start > end && step > 0) {
              return [];
            }
            if (step > 0) {
              for (i2 = start; i2 < end; i2 += step) {
                rl.push(list[i2]);
              }
            } else {
              for (i2 = start; i2 > end; i2 += step) {
                rl.push(list[i2]);
              }
            }
            return rl;
          }
          function slice2(list, rcSlice) {
            var colSlice, rowSlice;
            rcSlice = rcSlice || {};
            if (isNumber(rcSlice.row)) {
              if (isNumber(rcSlice.col))
                return list[rcSlice.row][rcSlice.col];
              var row = jStat2.rowa(list, rcSlice.row);
              colSlice = rcSlice.col || {};
              return _slice(row, colSlice.start, colSlice.end, colSlice.step);
            }
            if (isNumber(rcSlice.col)) {
              var col = jStat2.cola(list, rcSlice.col);
              rowSlice = rcSlice.row || {};
              return _slice(col, rowSlice.start, rowSlice.end, rowSlice.step);
            }
            rowSlice = rcSlice.row || {};
            colSlice = rcSlice.col || {};
            var rows = _slice(list, rowSlice.start, rowSlice.end, rowSlice.step);
            return rows.map(function(row2) {
              return _slice(row2, colSlice.start, colSlice.end, colSlice.step);
            });
          }
          return slice2;
        })();
        jStat2.sliceAssign = function sliceAssign(A, rcSlice, B) {
          var nl, ml;
          if (isNumber(rcSlice.row)) {
            if (isNumber(rcSlice.col))
              return A[rcSlice.row][rcSlice.col] = B;
            rcSlice.col = rcSlice.col || {};
            rcSlice.col.start = rcSlice.col.start || 0;
            rcSlice.col.end = rcSlice.col.end || A[0].length;
            rcSlice.col.step = rcSlice.col.step || 1;
            nl = jStat2.arange(
              rcSlice.col.start,
              Math2.min(A.length, rcSlice.col.end),
              rcSlice.col.step
            );
            var m = rcSlice.row;
            nl.forEach(function(n2, i2) {
              A[m][n2] = B[i2];
            });
            return A;
          }
          if (isNumber(rcSlice.col)) {
            rcSlice.row = rcSlice.row || {};
            rcSlice.row.start = rcSlice.row.start || 0;
            rcSlice.row.end = rcSlice.row.end || A.length;
            rcSlice.row.step = rcSlice.row.step || 1;
            ml = jStat2.arange(
              rcSlice.row.start,
              Math2.min(A[0].length, rcSlice.row.end),
              rcSlice.row.step
            );
            var n = rcSlice.col;
            ml.forEach(function(m2, j) {
              A[m2][n] = B[j];
            });
            return A;
          }
          if (B[0].length === undefined2) {
            B = [B];
          }
          rcSlice.row.start = rcSlice.row.start || 0;
          rcSlice.row.end = rcSlice.row.end || A.length;
          rcSlice.row.step = rcSlice.row.step || 1;
          rcSlice.col.start = rcSlice.col.start || 0;
          rcSlice.col.end = rcSlice.col.end || A[0].length;
          rcSlice.col.step = rcSlice.col.step || 1;
          ml = jStat2.arange(
            rcSlice.row.start,
            Math2.min(A.length, rcSlice.row.end),
            rcSlice.row.step
          );
          nl = jStat2.arange(
            rcSlice.col.start,
            Math2.min(A[0].length, rcSlice.col.end),
            rcSlice.col.step
          );
          ml.forEach(function(m2, i2) {
            nl.forEach(function(n2, j) {
              A[m2][n2] = B[i2][j];
            });
          });
          return A;
        };
        jStat2.diagonal = function diagonal(diagArray) {
          var mat = jStat2.zeros(diagArray.length, diagArray.length);
          diagArray.forEach(function(t, i2) {
            mat[i2][i2] = t;
          });
          return mat;
        };
        jStat2.copy = function copy(A) {
          return A.map(function(row) {
            if (isNumber(row))
              return row;
            return row.map(function(t) {
              return t;
            });
          });
        };
        var jProto = jStat2.prototype;
        jProto.length = 0;
        jProto.push = Array.prototype.push;
        jProto.sort = Array.prototype.sort;
        jProto.splice = Array.prototype.splice;
        jProto.slice = Array.prototype.slice;
        jProto.toArray = function toArray() {
          return this.length > 1 ? slice.call(this) : slice.call(this)[0];
        };
        jProto.map = function map(func, toAlter) {
          return jStat2(jStat2.map(this, func, toAlter));
        };
        jProto.cumreduce = function cumreduce(func, toAlter) {
          return jStat2(jStat2.cumreduce(this, func, toAlter));
        };
        jProto.alter = function alter(func) {
          jStat2.alter(this, func);
          return this;
        };
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function(func) {
              var self = this, results;
              if (func) {
                setTimeout(function() {
                  func.call(self, jProto[passfunc].call(self));
                });
                return this;
              }
              results = jStat2[passfunc](this);
              return isArray(results) ? jStat2(results) : results;
            };
          })(funcs[i2]);
        })("transpose clear symmetric rows cols dimensions diag antidiag".split(" "));
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function(index, func) {
              var self = this;
              if (func) {
                setTimeout(function() {
                  func.call(self, jProto[passfunc].call(self, index));
                });
                return this;
              }
              return jStat2(jStat2[passfunc](this, index));
            };
          })(funcs[i2]);
        })("row col".split(" "));
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function() {
              return jStat2(jStat2[passfunc].apply(null, arguments));
            };
          })(funcs[i2]);
        })("create zeros ones rand identity".split(" "));
        return jStat2;
      })(Math);
      (function(jStat2, Math2) {
        var isFunction = jStat2.utils.isFunction;
        function ascNum(a, b) {
          return a - b;
        }
        function clip(arg, min, max) {
          return Math2.max(min, Math2.min(arg, max));
        }
        jStat2.sum = function sum(arr) {
          var sum2 = 0;
          var i2 = arr.length;
          while (--i2 >= 0)
            sum2 += arr[i2];
          return sum2;
        };
        jStat2.sumsqrd = function sumsqrd(arr) {
          var sum = 0;
          var i2 = arr.length;
          while (--i2 >= 0)
            sum += arr[i2] * arr[i2];
          return sum;
        };
        jStat2.sumsqerr = function sumsqerr(arr) {
          var mean = jStat2.mean(arr);
          var sum = 0;
          var i2 = arr.length;
          var tmp;
          while (--i2 >= 0) {
            tmp = arr[i2] - mean;
            sum += tmp * tmp;
          }
          return sum;
        };
        jStat2.sumrow = function sumrow(arr) {
          var sum = 0;
          var i2 = arr.length;
          while (--i2 >= 0)
            sum += arr[i2];
          return sum;
        };
        jStat2.product = function product(arr) {
          var prod = 1;
          var i2 = arr.length;
          while (--i2 >= 0)
            prod *= arr[i2];
          return prod;
        };
        jStat2.min = function min(arr) {
          var low = arr[0];
          var i2 = 0;
          while (++i2 < arr.length)
            if (arr[i2] < low)
              low = arr[i2];
          return low;
        };
        jStat2.max = function max(arr) {
          var high = arr[0];
          var i2 = 0;
          while (++i2 < arr.length)
            if (arr[i2] > high)
              high = arr[i2];
          return high;
        };
        jStat2.unique = function unique(arr) {
          var hash = {}, _arr = [];
          for (var i2 = 0; i2 < arr.length; i2++) {
            if (!hash[arr[i2]]) {
              hash[arr[i2]] = true;
              _arr.push(arr[i2]);
            }
          }
          return _arr;
        };
        jStat2.mean = function mean(arr) {
          return jStat2.sum(arr) / arr.length;
        };
        jStat2.meansqerr = function meansqerr(arr) {
          return jStat2.sumsqerr(arr) / arr.length;
        };
        jStat2.geomean = function geomean(arr) {
          var logs = arr.map(Math2.log);
          var meanOfLogs = jStat2.mean(logs);
          return Math2.exp(meanOfLogs);
        };
        jStat2.median = function median(arr) {
          var arrlen = arr.length;
          var _arr = arr.slice().sort(ascNum);
          return !(arrlen & 1) ? (_arr[arrlen / 2 - 1] + _arr[arrlen / 2]) / 2 : _arr[arrlen / 2 | 0];
        };
        jStat2.cumsum = function cumsum(arr) {
          return jStat2.cumreduce(arr, function(a, b) {
            return a + b;
          });
        };
        jStat2.cumprod = function cumprod(arr) {
          return jStat2.cumreduce(arr, function(a, b) {
            return a * b;
          });
        };
        jStat2.diff = function diff(arr) {
          var diffs = [];
          var arrLen = arr.length;
          var i2;
          for (i2 = 1; i2 < arrLen; i2++)
            diffs.push(arr[i2] - arr[i2 - 1]);
          return diffs;
        };
        jStat2.rank = function(arr) {
          var i2;
          var distinctNumbers = [];
          var numberCounts = {};
          for (i2 = 0; i2 < arr.length; i2++) {
            var number3 = arr[i2];
            if (numberCounts[number3]) {
              numberCounts[number3]++;
            } else {
              numberCounts[number3] = 1;
              distinctNumbers.push(number3);
            }
          }
          var sortedDistinctNumbers = distinctNumbers.sort(ascNum);
          var numberRanks = {};
          var currentRank = 1;
          for (i2 = 0; i2 < sortedDistinctNumbers.length; i2++) {
            var number3 = sortedDistinctNumbers[i2];
            var count = numberCounts[number3];
            var first = currentRank;
            var last = currentRank + count - 1;
            var rank = (first + last) / 2;
            numberRanks[number3] = rank;
            currentRank += count;
          }
          return arr.map(function(number4) {
            return numberRanks[number4];
          });
        };
        jStat2.mode = function mode(arr) {
          var arrLen = arr.length;
          var _arr = arr.slice().sort(ascNum);
          var count = 1;
          var maxCount = 0;
          var numMaxCount = 0;
          var mode_arr = [];
          var i2;
          for (i2 = 0; i2 < arrLen; i2++) {
            if (_arr[i2] === _arr[i2 + 1]) {
              count++;
            } else {
              if (count > maxCount) {
                mode_arr = [_arr[i2]];
                maxCount = count;
                numMaxCount = 0;
              } else if (count === maxCount) {
                mode_arr.push(_arr[i2]);
                numMaxCount++;
              }
              count = 1;
            }
          }
          return numMaxCount === 0 ? mode_arr[0] : mode_arr;
        };
        jStat2.range = function range(arr) {
          return jStat2.max(arr) - jStat2.min(arr);
        };
        jStat2.variance = function variance(arr, flag) {
          return jStat2.sumsqerr(arr) / (arr.length - (flag ? 1 : 0));
        };
        jStat2.pooledvariance = function pooledvariance(arr) {
          var sumsqerr = arr.reduce(function(a, samples) {
            return a + jStat2.sumsqerr(samples);
          }, 0);
          var count = arr.reduce(function(a, samples) {
            return a + samples.length;
          }, 0);
          return sumsqerr / (count - arr.length);
        };
        jStat2.deviation = function(arr) {
          var mean = jStat2.mean(arr);
          var arrlen = arr.length;
          var dev = new Array(arrlen);
          for (var i2 = 0; i2 < arrlen; i2++) {
            dev[i2] = arr[i2] - mean;
          }
          return dev;
        };
        jStat2.stdev = function stdev(arr, flag) {
          return Math2.sqrt(jStat2.variance(arr, flag));
        };
        jStat2.pooledstdev = function pooledstdev(arr) {
          return Math2.sqrt(jStat2.pooledvariance(arr));
        };
        jStat2.meandev = function meandev(arr) {
          var mean = jStat2.mean(arr);
          var a = [];
          for (var i2 = arr.length - 1; i2 >= 0; i2--) {
            a.push(Math2.abs(arr[i2] - mean));
          }
          return jStat2.mean(a);
        };
        jStat2.meddev = function meddev(arr) {
          var median = jStat2.median(arr);
          var a = [];
          for (var i2 = arr.length - 1; i2 >= 0; i2--) {
            a.push(Math2.abs(arr[i2] - median));
          }
          return jStat2.median(a);
        };
        jStat2.coeffvar = function coeffvar(arr) {
          return jStat2.stdev(arr) / jStat2.mean(arr);
        };
        jStat2.quartiles = function quartiles(arr) {
          var arrlen = arr.length;
          var _arr = arr.slice().sort(ascNum);
          return [
            _arr[Math2.round(arrlen / 4) - 1],
            _arr[Math2.round(arrlen / 2) - 1],
            _arr[Math2.round(arrlen * 3 / 4) - 1]
          ];
        };
        jStat2.quantiles = function quantiles(arr, quantilesArray, alphap, betap) {
          var sortedArray = arr.slice().sort(ascNum);
          var quantileVals = [quantilesArray.length];
          var n = arr.length;
          var i2, p, m, aleph, k, gamma;
          if (typeof alphap === "undefined")
            alphap = 3 / 8;
          if (typeof betap === "undefined")
            betap = 3 / 8;
          for (i2 = 0; i2 < quantilesArray.length; i2++) {
            p = quantilesArray[i2];
            m = alphap + p * (1 - alphap - betap);
            aleph = n * p + m;
            k = Math2.floor(clip(aleph, 1, n - 1));
            gamma = clip(aleph - k, 0, 1);
            quantileVals[i2] = (1 - gamma) * sortedArray[k - 1] + gamma * sortedArray[k];
          }
          return quantileVals;
        };
        jStat2.percentile = function percentile(arr, k, exclusive) {
          var _arr = arr.slice().sort(ascNum);
          var realIndex = k * (_arr.length + (exclusive ? 1 : -1)) + (exclusive ? 0 : 1);
          var index = parseInt(realIndex);
          var frac = realIndex - index;
          if (index + 1 < _arr.length) {
            return _arr[index - 1] + frac * (_arr[index] - _arr[index - 1]);
          } else {
            return _arr[index - 1];
          }
        };
        jStat2.percentileOfScore = function percentileOfScore(arr, score, kind) {
          var counter = 0;
          var len = arr.length;
          var strict = false;
          var value, i2;
          if (kind === "strict")
            strict = true;
          for (i2 = 0; i2 < len; i2++) {
            value = arr[i2];
            if (strict && value < score || !strict && value <= score) {
              counter++;
            }
          }
          return counter / len;
        };
        jStat2.histogram = function histogram(arr, binCnt) {
          binCnt = binCnt || 4;
          var first = jStat2.min(arr);
          var binWidth = (jStat2.max(arr) - first) / binCnt;
          var len = arr.length;
          var bins = [];
          var i2;
          for (i2 = 0; i2 < binCnt; i2++)
            bins[i2] = 0;
          for (i2 = 0; i2 < len; i2++)
            bins[Math2.min(Math2.floor((arr[i2] - first) / binWidth), binCnt - 1)] += 1;
          return bins;
        };
        jStat2.covariance = function covariance(arr1, arr2) {
          var u = jStat2.mean(arr1);
          var v = jStat2.mean(arr2);
          var arr1Len = arr1.length;
          var sq_dev = new Array(arr1Len);
          var i2;
          for (i2 = 0; i2 < arr1Len; i2++)
            sq_dev[i2] = (arr1[i2] - u) * (arr2[i2] - v);
          return jStat2.sum(sq_dev) / (arr1Len - 1);
        };
        jStat2.corrcoeff = function corrcoeff(arr1, arr2) {
          return jStat2.covariance(arr1, arr2) / jStat2.stdev(arr1, 1) / jStat2.stdev(arr2, 1);
        };
        jStat2.spearmancoeff = function(arr1, arr2) {
          arr1 = jStat2.rank(arr1);
          arr2 = jStat2.rank(arr2);
          return jStat2.corrcoeff(arr1, arr2);
        };
        jStat2.stanMoment = function stanMoment(arr, n) {
          var mu = jStat2.mean(arr);
          var sigma = jStat2.stdev(arr);
          var len = arr.length;
          var skewSum = 0;
          for (var i2 = 0; i2 < len; i2++)
            skewSum += Math2.pow((arr[i2] - mu) / sigma, n);
          return skewSum / arr.length;
        };
        jStat2.skewness = function skewness(arr) {
          return jStat2.stanMoment(arr, 3);
        };
        jStat2.kurtosis = function kurtosis(arr) {
          return jStat2.stanMoment(arr, 4) - 3;
        };
        var jProto = jStat2.prototype;
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function(fullbool, func) {
              var arr = [];
              var i3 = 0;
              var tmpthis = this;
              if (isFunction(fullbool)) {
                func = fullbool;
                fullbool = false;
              }
              if (func) {
                setTimeout(function() {
                  func.call(tmpthis, jProto[passfunc].call(tmpthis, fullbool));
                });
                return this;
              }
              if (this.length > 1) {
                tmpthis = fullbool === true ? this : this.transpose();
                for (; i3 < tmpthis.length; i3++)
                  arr[i3] = jStat2[passfunc](tmpthis[i3]);
                return arr;
              }
              return jStat2[passfunc](this[0], fullbool);
            };
          })(funcs[i2]);
        })("cumsum cumprod".split(" "));
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function(fullbool, func) {
              var arr = [];
              var i3 = 0;
              var tmpthis = this;
              if (isFunction(fullbool)) {
                func = fullbool;
                fullbool = false;
              }
              if (func) {
                setTimeout(function() {
                  func.call(tmpthis, jProto[passfunc].call(tmpthis, fullbool));
                });
                return this;
              }
              if (this.length > 1) {
                if (passfunc !== "sumrow")
                  tmpthis = fullbool === true ? this : this.transpose();
                for (; i3 < tmpthis.length; i3++)
                  arr[i3] = jStat2[passfunc](tmpthis[i3]);
                return fullbool === true ? jStat2[passfunc](jStat2.utils.toVector(arr)) : arr;
              }
              return jStat2[passfunc](this[0], fullbool);
            };
          })(funcs[i2]);
        })("sum sumsqrd sumsqerr sumrow product min max unique mean meansqerr geomean median diff rank mode range variance deviation stdev meandev meddev coeffvar quartiles histogram skewness kurtosis".split(" "));
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jProto[passfunc] = function() {
              var arr = [];
              var i3 = 0;
              var tmpthis = this;
              var args = Array.prototype.slice.call(arguments);
              var callbackFunction;
              if (isFunction(args[args.length - 1])) {
                callbackFunction = args[args.length - 1];
                var argsToPass = args.slice(0, args.length - 1);
                setTimeout(function() {
                  callbackFunction.call(
                    tmpthis,
                    jProto[passfunc].apply(tmpthis, argsToPass)
                  );
                });
                return this;
              } else {
                callbackFunction = void 0;
                var curriedFunction = function curriedFunction2(vector) {
                  return jStat2[passfunc].apply(tmpthis, [vector].concat(args));
                };
              }
              if (this.length > 1) {
                tmpthis = tmpthis.transpose();
                for (; i3 < tmpthis.length; i3++)
                  arr[i3] = curriedFunction(tmpthis[i3]);
                return arr;
              }
              return curriedFunction(this[0]);
            };
          })(funcs[i2]);
        })("quantiles percentileOfScore".split(" "));
      })(jStat, Math);
      (function(jStat2, Math2) {
        jStat2.gammaln = function gammaln(x2) {
          var j = 0;
          var cof = [
            76.18009172947146,
            -86.50532032941678,
            24.01409824083091,
            -1.231739572450155,
            0.001208650973866179,
            -5395239384953e-18
          ];
          var ser = 1.000000000190015;
          var xx, y, tmp;
          tmp = (y = xx = x2) + 5.5;
          tmp -= (xx + 0.5) * Math2.log(tmp);
          for (; j < 6; j++)
            ser += cof[j] / ++y;
          return Math2.log(2.5066282746310007 * ser / xx) - tmp;
        };
        jStat2.loggam = function loggam(x2) {
          var x0, x22, xp, gl, gl0;
          var k, n;
          var a = [
            0.08333333333333333,
            -0.002777777777777778,
            7936507936507937e-19,
            -5952380952380952e-19,
            8417508417508418e-19,
            -0.001917526917526918,
            0.00641025641025641,
            -0.02955065359477124,
            0.1796443723688307,
            -1.3924322169059
          ];
          x0 = x2;
          n = 0;
          if (x2 == 1 || x2 == 2) {
            return 0;
          }
          if (x2 <= 7) {
            n = Math2.floor(7 - x2);
            x0 = x2 + n;
          }
          x22 = 1 / (x0 * x0);
          xp = 2 * Math2.PI;
          gl0 = a[9];
          for (k = 8; k >= 0; k--) {
            gl0 *= x22;
            gl0 += a[k];
          }
          gl = gl0 / x0 + 0.5 * Math2.log(xp) + (x0 - 0.5) * Math2.log(x0) - x0;
          if (x2 <= 7) {
            for (k = 1; k <= n; k++) {
              gl -= Math2.log(x0 - 1);
              x0 -= 1;
            }
          }
          return gl;
        };
        jStat2.gammafn = function gammafn(x2) {
          var p = [
            -1.716185138865495,
            24.76565080557592,
            -379.80425647094563,
            629.3311553128184,
            866.9662027904133,
            -31451.272968848367,
            -36144.413418691176,
            66456.14382024054
          ];
          var q = [
            -30.8402300119739,
            315.35062697960416,
            -1015.1563674902192,
            -3107.771671572311,
            22538.11842098015,
            4755.846277527881,
            -134659.9598649693,
            -115132.2596755535
          ];
          var fact = false;
          var n = 0;
          var xden = 0;
          var xnum = 0;
          var y = x2;
          var i2, z, yi, res;
          if (x2 > 171.6243769536076) {
            return Infinity;
          }
          if (y <= 0) {
            res = y % 1 + 36e-17;
            if (res) {
              fact = (!(y & 1) ? 1 : -1) * Math2.PI / Math2.sin(Math2.PI * res);
              y = 1 - y;
            } else {
              return Infinity;
            }
          }
          yi = y;
          if (y < 1) {
            z = y++;
          } else {
            z = (y -= n = (y | 0) - 1) - 1;
          }
          for (i2 = 0; i2 < 8; ++i2) {
            xnum = (xnum + p[i2]) * z;
            xden = xden * z + q[i2];
          }
          res = xnum / xden + 1;
          if (yi < y) {
            res /= yi;
          } else if (yi > y) {
            for (i2 = 0; i2 < n; ++i2) {
              res *= y;
              y++;
            }
          }
          if (fact) {
            res = fact / res;
          }
          return res;
        };
        jStat2.gammap = function gammap(a, x2) {
          return jStat2.lowRegGamma(a, x2) * jStat2.gammafn(a);
        };
        jStat2.lowRegGamma = function lowRegGamma(a, x2) {
          var aln = jStat2.gammaln(a);
          var ap = a;
          var sum = 1 / a;
          var del = sum;
          var b = x2 + 1 - a;
          var c = 1 / 1e-30;
          var d = 1 / b;
          var h = d;
          var i2 = 1;
          var ITMAX = -~(Math2.log(a >= 1 ? a : 1 / a) * 8.5 + a * 0.4 + 17);
          var an;
          if (x2 < 0 || a <= 0) {
            return NaN;
          } else if (x2 < a + 1) {
            for (; i2 <= ITMAX; i2++) {
              sum += del *= x2 / ++ap;
            }
            return sum * Math2.exp(-x2 + a * Math2.log(x2) - aln);
          }
          for (; i2 <= ITMAX; i2++) {
            an = -i2 * (i2 - a);
            b += 2;
            d = an * d + b;
            c = b + an / c;
            d = 1 / d;
            h *= d * c;
          }
          return 1 - h * Math2.exp(-x2 + a * Math2.log(x2) - aln);
        };
        jStat2.factorialln = function factorialln(n) {
          return n < 0 ? NaN : jStat2.gammaln(n + 1);
        };
        jStat2.factorial = function factorial(n) {
          return n < 0 ? NaN : jStat2.gammafn(n + 1);
        };
        jStat2.combination = function combination(n, m) {
          return n > 170 || m > 170 ? Math2.exp(jStat2.combinationln(n, m)) : jStat2.factorial(n) / jStat2.factorial(m) / jStat2.factorial(n - m);
        };
        jStat2.combinationln = function combinationln(n, m) {
          return jStat2.factorialln(n) - jStat2.factorialln(m) - jStat2.factorialln(n - m);
        };
        jStat2.permutation = function permutation(n, m) {
          return jStat2.factorial(n) / jStat2.factorial(n - m);
        };
        jStat2.betafn = function betafn(x2, y) {
          if (x2 <= 0 || y <= 0)
            return void 0;
          return x2 + y > 170 ? Math2.exp(jStat2.betaln(x2, y)) : jStat2.gammafn(x2) * jStat2.gammafn(y) / jStat2.gammafn(x2 + y);
        };
        jStat2.betaln = function betaln(x2, y) {
          return jStat2.gammaln(x2) + jStat2.gammaln(y) - jStat2.gammaln(x2 + y);
        };
        jStat2.betacf = function betacf(x2, a, b) {
          var fpmin = 1e-30;
          var m = 1;
          var qab = a + b;
          var qap = a + 1;
          var qam = a - 1;
          var c = 1;
          var d = 1 - qab * x2 / qap;
          var m2, aa, del, h;
          if (Math2.abs(d) < fpmin)
            d = fpmin;
          d = 1 / d;
          h = d;
          for (; m <= 100; m++) {
            m2 = 2 * m;
            aa = m * (b - m) * x2 / ((qam + m2) * (a + m2));
            d = 1 + aa * d;
            if (Math2.abs(d) < fpmin)
              d = fpmin;
            c = 1 + aa / c;
            if (Math2.abs(c) < fpmin)
              c = fpmin;
            d = 1 / d;
            h *= d * c;
            aa = -(a + m) * (qab + m) * x2 / ((a + m2) * (qap + m2));
            d = 1 + aa * d;
            if (Math2.abs(d) < fpmin)
              d = fpmin;
            c = 1 + aa / c;
            if (Math2.abs(c) < fpmin)
              c = fpmin;
            d = 1 / d;
            del = d * c;
            h *= del;
            if (Math2.abs(del - 1) < 3e-7)
              break;
          }
          return h;
        };
        jStat2.gammapinv = function gammapinv(p, a) {
          var j = 0;
          var a1 = a - 1;
          var EPS = 1e-8;
          var gln = jStat2.gammaln(a);
          var x2, err2, t, u, pp, lna1, afac;
          if (p >= 1)
            return Math2.max(100, a + 100 * Math2.sqrt(a));
          if (p <= 0)
            return 0;
          if (a > 1) {
            lna1 = Math2.log(a1);
            afac = Math2.exp(a1 * (lna1 - 1) - gln);
            pp = p < 0.5 ? p : 1 - p;
            t = Math2.sqrt(-2 * Math2.log(pp));
            x2 = (2.30753 + t * 0.27061) / (1 + t * (0.99229 + t * 0.04481)) - t;
            if (p < 0.5)
              x2 = -x2;
            x2 = Math2.max(
              1e-3,
              a * Math2.pow(1 - 1 / (9 * a) - x2 / (3 * Math2.sqrt(a)), 3)
            );
          } else {
            t = 1 - a * (0.253 + a * 0.12);
            if (p < t)
              x2 = Math2.pow(p / t, 1 / a);
            else
              x2 = 1 - Math2.log(1 - (p - t) / (1 - t));
          }
          for (; j < 12; j++) {
            if (x2 <= 0)
              return 0;
            err2 = jStat2.lowRegGamma(a, x2) - p;
            if (a > 1)
              t = afac * Math2.exp(-(x2 - a1) + a1 * (Math2.log(x2) - lna1));
            else
              t = Math2.exp(-x2 + a1 * Math2.log(x2) - gln);
            u = err2 / t;
            x2 -= t = u / (1 - 0.5 * Math2.min(1, u * ((a - 1) / x2 - 1)));
            if (x2 <= 0)
              x2 = 0.5 * (x2 + t);
            if (Math2.abs(t) < EPS * x2)
              break;
          }
          return x2;
        };
        jStat2.erf = function erf(x2) {
          var cof = [
            -1.3026537197817094,
            0.6419697923564902,
            0.019476473204185836,
            -0.00956151478680863,
            -946595344482036e-18,
            366839497852761e-18,
            42523324806907e-18,
            -20278578112534e-18,
            -1624290004647e-18,
            130365583558e-17,
            15626441722e-18,
            -85238095915e-18,
            6529054439e-18,
            5059343495e-18,
            -991364156e-18,
            -227365122e-18,
            96467911e-18,
            2394038e-18,
            -6886027e-18,
            894487e-18,
            313092e-18,
            -112708e-18,
            381e-18,
            7106e-18,
            -1523e-18,
            -94e-18,
            121e-18,
            -28e-18
          ];
          var j = cof.length - 1;
          var isneg = false;
          var d = 0;
          var dd = 0;
          var t, ty, tmp, res;
          if (x2 < 0) {
            x2 = -x2;
            isneg = true;
          }
          t = 2 / (2 + x2);
          ty = 4 * t - 2;
          for (; j > 0; j--) {
            tmp = d;
            d = ty * d - dd + cof[j];
            dd = tmp;
          }
          res = t * Math2.exp(-x2 * x2 + 0.5 * (cof[0] + ty * d) - dd);
          return isneg ? res - 1 : 1 - res;
        };
        jStat2.erfc = function erfc(x2) {
          return 1 - jStat2.erf(x2);
        };
        jStat2.erfcinv = function erfcinv(p) {
          var j = 0;
          var x2, err2, t, pp;
          if (p >= 2)
            return -100;
          if (p <= 0)
            return 100;
          pp = p < 1 ? p : 2 - p;
          t = Math2.sqrt(-2 * Math2.log(pp / 2));
          x2 = -0.70711 * ((2.30753 + t * 0.27061) / (1 + t * (0.99229 + t * 0.04481)) - t);
          for (; j < 2; j++) {
            err2 = jStat2.erfc(x2) - pp;
            x2 += err2 / (1.1283791670955126 * Math2.exp(-x2 * x2) - x2 * err2);
          }
          return p < 1 ? x2 : -x2;
        };
        jStat2.ibetainv = function ibetainv(p, a, b) {
          var EPS = 1e-8;
          var a1 = a - 1;
          var b1 = b - 1;
          var j = 0;
          var lna, lnb, pp, t, u, err2, x2, al, h, w, afac;
          if (p <= 0)
            return 0;
          if (p >= 1)
            return 1;
          if (a >= 1 && b >= 1) {
            pp = p < 0.5 ? p : 1 - p;
            t = Math2.sqrt(-2 * Math2.log(pp));
            x2 = (2.30753 + t * 0.27061) / (1 + t * (0.99229 + t * 0.04481)) - t;
            if (p < 0.5)
              x2 = -x2;
            al = (x2 * x2 - 3) / 6;
            h = 2 / (1 / (2 * a - 1) + 1 / (2 * b - 1));
            w = x2 * Math2.sqrt(al + h) / h - (1 / (2 * b - 1) - 1 / (2 * a - 1)) * (al + 5 / 6 - 2 / (3 * h));
            x2 = a / (a + b * Math2.exp(2 * w));
          } else {
            lna = Math2.log(a / (a + b));
            lnb = Math2.log(b / (a + b));
            t = Math2.exp(a * lna) / a;
            u = Math2.exp(b * lnb) / b;
            w = t + u;
            if (p < t / w)
              x2 = Math2.pow(a * w * p, 1 / a);
            else
              x2 = 1 - Math2.pow(b * w * (1 - p), 1 / b);
          }
          afac = -jStat2.gammaln(a) - jStat2.gammaln(b) + jStat2.gammaln(a + b);
          for (; j < 10; j++) {
            if (x2 === 0 || x2 === 1)
              return x2;
            err2 = jStat2.ibeta(x2, a, b) - p;
            t = Math2.exp(a1 * Math2.log(x2) + b1 * Math2.log(1 - x2) + afac);
            u = err2 / t;
            x2 -= t = u / (1 - 0.5 * Math2.min(1, u * (a1 / x2 - b1 / (1 - x2))));
            if (x2 <= 0)
              x2 = 0.5 * (x2 + t);
            if (x2 >= 1)
              x2 = 0.5 * (x2 + t + 1);
            if (Math2.abs(t) < EPS * x2 && j > 0)
              break;
          }
          return x2;
        };
        jStat2.ibeta = function ibeta(x2, a, b) {
          var bt = x2 === 0 || x2 === 1 ? 0 : Math2.exp(jStat2.gammaln(a + b) - jStat2.gammaln(a) - jStat2.gammaln(b) + a * Math2.log(x2) + b * Math2.log(1 - x2));
          if (x2 < 0 || x2 > 1)
            return false;
          if (x2 < (a + 1) / (a + b + 2))
            return bt * jStat2.betacf(x2, a, b) / a;
          return 1 - bt * jStat2.betacf(1 - x2, b, a) / b;
        };
        jStat2.randn = function randn(n, m) {
          var u, v, x2, y, q;
          if (!m)
            m = n;
          if (n)
            return jStat2.create(n, m, function() {
              return jStat2.randn();
            });
          do {
            u = jStat2._random_fn();
            v = 1.7156 * (jStat2._random_fn() - 0.5);
            x2 = u - 0.449871;
            y = Math2.abs(v) + 0.386595;
            q = x2 * x2 + y * (0.196 * y - 0.25472 * x2);
          } while (q > 0.27597 && (q > 0.27846 || v * v > -4 * Math2.log(u) * u * u));
          return v / u;
        };
        jStat2.randg = function randg(shape, n, m) {
          var oalph = shape;
          var a1, a2, u, v, x2, mat;
          if (!m)
            m = n;
          if (!shape)
            shape = 1;
          if (n) {
            mat = jStat2.zeros(n, m);
            mat.alter(function() {
              return jStat2.randg(shape);
            });
            return mat;
          }
          if (shape < 1)
            shape += 1;
          a1 = shape - 1 / 3;
          a2 = 1 / Math2.sqrt(9 * a1);
          do {
            do {
              x2 = jStat2.randn();
              v = 1 + a2 * x2;
            } while (v <= 0);
            v = v * v * v;
            u = jStat2._random_fn();
          } while (u > 1 - 0.331 * Math2.pow(x2, 4) && Math2.log(u) > 0.5 * x2 * x2 + a1 * (1 - v + Math2.log(v)));
          if (shape == oalph)
            return a1 * v;
          do {
            u = jStat2._random_fn();
          } while (u === 0);
          return Math2.pow(u, 1 / oalph) * a1 * v;
        };
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jStat2.fn[passfunc] = function() {
              return jStat2(
                jStat2.map(this, function(value) {
                  return jStat2[passfunc](value);
                })
              );
            };
          })(funcs[i2]);
        })("gammaln gammafn factorial factorialln".split(" "));
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jStat2.fn[passfunc] = function() {
              return jStat2(jStat2[passfunc].apply(null, arguments));
            };
          })(funcs[i2]);
        })("randn".split(" "));
      })(jStat, Math);
      (function(jStat2, Math2) {
        (function(list) {
          for (var i2 = 0; i2 < list.length; i2++) (function(func) {
            jStat2[func] = function f(a, b, c) {
              if (!(this instanceof f))
                return new f(a, b, c);
              this._a = a;
              this._b = b;
              this._c = c;
              return this;
            };
            jStat2.fn[func] = function(a, b, c) {
              var newthis = jStat2[func](a, b, c);
              newthis.data = this;
              return newthis;
            };
            jStat2[func].prototype.sample = function(arr) {
              var a = this._a;
              var b = this._b;
              var c = this._c;
              if (arr)
                return jStat2.alter(arr, function() {
                  return jStat2[func].sample(a, b, c);
                });
              else
                return jStat2[func].sample(a, b, c);
            };
            (function(vals) {
              for (var i3 = 0; i3 < vals.length; i3++) (function(fnfunc) {
                jStat2[func].prototype[fnfunc] = function(x2) {
                  var a = this._a;
                  var b = this._b;
                  var c = this._c;
                  if (!x2 && x2 !== 0)
                    x2 = this.data;
                  if (typeof x2 !== "number") {
                    return jStat2.fn.map.call(x2, function(x3) {
                      return jStat2[func][fnfunc](x3, a, b, c);
                    });
                  }
                  return jStat2[func][fnfunc](x2, a, b, c);
                };
              })(vals[i3]);
            })("pdf cdf inv".split(" "));
            (function(vals) {
              for (var i3 = 0; i3 < vals.length; i3++) (function(fnfunc) {
                jStat2[func].prototype[fnfunc] = function() {
                  return jStat2[func][fnfunc](this._a, this._b, this._c);
                };
              })(vals[i3]);
            })("mean median mode variance".split(" "));
          })(list[i2]);
        })("beta centralF cauchy chisquare exponential gamma invgamma kumaraswamy laplace lognormal noncentralt normal pareto studentt weibull uniform binomial negbin hypgeom poisson triangular tukey arcsine".split(" "));
        jStat2.extend(jStat2.beta, {
          pdf: function pdf(x2, alpha, beta) {
            if (x2 > 1 || x2 < 0)
              return 0;
            if (alpha == 1 && beta == 1)
              return 1;
            if (alpha < 512 && beta < 512) {
              return Math2.pow(x2, alpha - 1) * Math2.pow(1 - x2, beta - 1) / jStat2.betafn(alpha, beta);
            } else {
              return Math2.exp((alpha - 1) * Math2.log(x2) + (beta - 1) * Math2.log(1 - x2) - jStat2.betaln(alpha, beta));
            }
          },
          cdf: function cdf(x2, alpha, beta) {
            return x2 > 1 || x2 < 0 ? (x2 > 1) * 1 : jStat2.ibeta(x2, alpha, beta);
          },
          inv: function inv(x2, alpha, beta) {
            return jStat2.ibetainv(x2, alpha, beta);
          },
          mean: function mean(alpha, beta) {
            return alpha / (alpha + beta);
          },
          median: function median(alpha, beta) {
            return jStat2.ibetainv(0.5, alpha, beta);
          },
          mode: function mode(alpha, beta) {
            return (alpha - 1) / (alpha + beta - 2);
          },
          // return a random sample
          sample: function sample(alpha, beta) {
            var u = jStat2.randg(alpha);
            return u / (u + jStat2.randg(beta));
          },
          variance: function variance(alpha, beta) {
            return alpha * beta / (Math2.pow(alpha + beta, 2) * (alpha + beta + 1));
          }
        });
        jStat2.extend(jStat2.centralF, {
          // This implementation of the pdf function avoids float overflow
          // See the way that R calculates this value:
          // https://svn.r-project.org/R/trunk/src/nmath/df.c
          pdf: function pdf(x2, df1, df2) {
            var p, q, f;
            if (x2 < 0)
              return 0;
            if (df1 <= 2) {
              if (x2 === 0 && df1 < 2) {
                return Infinity;
              }
              if (x2 === 0 && df1 === 2) {
                return 1;
              }
              return 1 / jStat2.betafn(df1 / 2, df2 / 2) * Math2.pow(df1 / df2, df1 / 2) * Math2.pow(x2, df1 / 2 - 1) * Math2.pow(1 + df1 / df2 * x2, -(df1 + df2) / 2);
            }
            p = df1 * x2 / (df2 + x2 * df1);
            q = df2 / (df2 + x2 * df1);
            f = df1 * q / 2;
            return f * jStat2.binomial.pdf((df1 - 2) / 2, (df1 + df2 - 2) / 2, p);
          },
          cdf: function cdf(x2, df1, df2) {
            if (x2 < 0)
              return 0;
            return jStat2.ibeta(df1 * x2 / (df1 * x2 + df2), df1 / 2, df2 / 2);
          },
          inv: function inv(x2, df1, df2) {
            return df2 / (df1 * (1 / jStat2.ibetainv(x2, df1 / 2, df2 / 2) - 1));
          },
          mean: function mean(df1, df2) {
            return df2 > 2 ? df2 / (df2 - 2) : void 0;
          },
          mode: function mode(df1, df2) {
            return df1 > 2 ? df2 * (df1 - 2) / (df1 * (df2 + 2)) : void 0;
          },
          // return a random sample
          sample: function sample(df1, df2) {
            var x1 = jStat2.randg(df1 / 2) * 2;
            var x2 = jStat2.randg(df2 / 2) * 2;
            return x1 / df1 / (x2 / df2);
          },
          variance: function variance(df1, df2) {
            if (df2 <= 4)
              return void 0;
            return 2 * df2 * df2 * (df1 + df2 - 2) / (df1 * (df2 - 2) * (df2 - 2) * (df2 - 4));
          }
        });
        jStat2.extend(jStat2.cauchy, {
          pdf: function pdf(x2, local, scale) {
            if (scale < 0) {
              return 0;
            }
            return scale / (Math2.pow(x2 - local, 2) + Math2.pow(scale, 2)) / Math2.PI;
          },
          cdf: function cdf(x2, local, scale) {
            return Math2.atan((x2 - local) / scale) / Math2.PI + 0.5;
          },
          inv: function(p, local, scale) {
            return local + scale * Math2.tan(Math2.PI * (p - 0.5));
          },
          median: function median(local) {
            return local;
          },
          mode: function mode(local) {
            return local;
          },
          sample: function sample(local, scale) {
            return jStat2.randn() * Math2.sqrt(1 / (2 * jStat2.randg(0.5))) * scale + local;
          }
        });
        jStat2.extend(jStat2.chisquare, {
          pdf: function pdf(x2, dof) {
            if (x2 < 0)
              return 0;
            return x2 === 0 && dof === 2 ? 0.5 : Math2.exp((dof / 2 - 1) * Math2.log(x2) - x2 / 2 - dof / 2 * Math2.log(2) - jStat2.gammaln(dof / 2));
          },
          cdf: function cdf(x2, dof) {
            if (x2 < 0)
              return 0;
            return jStat2.lowRegGamma(dof / 2, x2 / 2);
          },
          inv: function(p, dof) {
            return 2 * jStat2.gammapinv(p, 0.5 * dof);
          },
          mean: function(dof) {
            return dof;
          },
          // TODO: this is an approximation (is there a better way?)
          median: function median(dof) {
            return dof * Math2.pow(1 - 2 / (9 * dof), 3);
          },
          mode: function mode(dof) {
            return dof - 2 > 0 ? dof - 2 : 0;
          },
          sample: function sample(dof) {
            return jStat2.randg(dof / 2) * 2;
          },
          variance: function variance(dof) {
            return 2 * dof;
          }
        });
        jStat2.extend(jStat2.exponential, {
          pdf: function pdf(x2, rate) {
            return x2 < 0 ? 0 : rate * Math2.exp(-rate * x2);
          },
          cdf: function cdf(x2, rate) {
            return x2 < 0 ? 0 : 1 - Math2.exp(-rate * x2);
          },
          inv: function(p, rate) {
            return -Math2.log(1 - p) / rate;
          },
          mean: function(rate) {
            return 1 / rate;
          },
          median: function(rate) {
            return 1 / rate * Math2.log(2);
          },
          mode: function mode() {
            return 0;
          },
          sample: function sample(rate) {
            return -1 / rate * Math2.log(jStat2._random_fn());
          },
          variance: function(rate) {
            return Math2.pow(rate, -2);
          }
        });
        jStat2.extend(jStat2.gamma, {
          pdf: function pdf(x2, shape, scale) {
            if (x2 < 0)
              return 0;
            return x2 === 0 && shape === 1 ? 1 / scale : Math2.exp((shape - 1) * Math2.log(x2) - x2 / scale - jStat2.gammaln(shape) - shape * Math2.log(scale));
          },
          cdf: function cdf(x2, shape, scale) {
            if (x2 < 0)
              return 0;
            return jStat2.lowRegGamma(shape, x2 / scale);
          },
          inv: function(p, shape, scale) {
            return jStat2.gammapinv(p, shape) * scale;
          },
          mean: function(shape, scale) {
            return shape * scale;
          },
          mode: function mode(shape, scale) {
            if (shape > 1) return (shape - 1) * scale;
            return void 0;
          },
          sample: function sample(shape, scale) {
            return jStat2.randg(shape) * scale;
          },
          variance: function variance(shape, scale) {
            return shape * scale * scale;
          }
        });
        jStat2.extend(jStat2.invgamma, {
          pdf: function pdf(x2, shape, scale) {
            if (x2 <= 0)
              return 0;
            return Math2.exp(-(shape + 1) * Math2.log(x2) - scale / x2 - jStat2.gammaln(shape) + shape * Math2.log(scale));
          },
          cdf: function cdf(x2, shape, scale) {
            if (x2 <= 0)
              return 0;
            return 1 - jStat2.lowRegGamma(shape, scale / x2);
          },
          inv: function(p, shape, scale) {
            return scale / jStat2.gammapinv(1 - p, shape);
          },
          mean: function(shape, scale) {
            return shape > 1 ? scale / (shape - 1) : void 0;
          },
          mode: function mode(shape, scale) {
            return scale / (shape + 1);
          },
          sample: function sample(shape, scale) {
            return scale / jStat2.randg(shape);
          },
          variance: function variance(shape, scale) {
            if (shape <= 2)
              return void 0;
            return scale * scale / ((shape - 1) * (shape - 1) * (shape - 2));
          }
        });
        jStat2.extend(jStat2.kumaraswamy, {
          pdf: function pdf(x2, alpha, beta) {
            if (x2 === 0 && alpha === 1)
              return beta;
            else if (x2 === 1 && beta === 1)
              return alpha;
            return Math2.exp(Math2.log(alpha) + Math2.log(beta) + (alpha - 1) * Math2.log(x2) + (beta - 1) * Math2.log(1 - Math2.pow(x2, alpha)));
          },
          cdf: function cdf(x2, alpha, beta) {
            if (x2 < 0)
              return 0;
            else if (x2 > 1)
              return 1;
            return 1 - Math2.pow(1 - Math2.pow(x2, alpha), beta);
          },
          inv: function inv(p, alpha, beta) {
            return Math2.pow(1 - Math2.pow(1 - p, 1 / beta), 1 / alpha);
          },
          mean: function(alpha, beta) {
            return beta * jStat2.gammafn(1 + 1 / alpha) * jStat2.gammafn(beta) / jStat2.gammafn(1 + 1 / alpha + beta);
          },
          median: function median(alpha, beta) {
            return Math2.pow(1 - Math2.pow(2, -1 / beta), 1 / alpha);
          },
          mode: function mode(alpha, beta) {
            if (!(alpha >= 1 && beta >= 1 && (alpha !== 1 && beta !== 1)))
              return void 0;
            return Math2.pow((alpha - 1) / (alpha * beta - 1), 1 / alpha);
          },
          variance: function variance() {
            throw new Error("variance not yet implemented");
          }
        });
        jStat2.extend(jStat2.lognormal, {
          pdf: function pdf(x2, mu, sigma) {
            if (x2 <= 0)
              return 0;
            return Math2.exp(-Math2.log(x2) - 0.5 * Math2.log(2 * Math2.PI) - Math2.log(sigma) - Math2.pow(Math2.log(x2) - mu, 2) / (2 * sigma * sigma));
          },
          cdf: function cdf(x2, mu, sigma) {
            if (x2 < 0)
              return 0;
            return 0.5 + 0.5 * jStat2.erf((Math2.log(x2) - mu) / Math2.sqrt(2 * sigma * sigma));
          },
          inv: function(p, mu, sigma) {
            return Math2.exp(-1.4142135623730951 * sigma * jStat2.erfcinv(2 * p) + mu);
          },
          mean: function mean(mu, sigma) {
            return Math2.exp(mu + sigma * sigma / 2);
          },
          median: function median(mu) {
            return Math2.exp(mu);
          },
          mode: function mode(mu, sigma) {
            return Math2.exp(mu - sigma * sigma);
          },
          sample: function sample(mu, sigma) {
            return Math2.exp(jStat2.randn() * sigma + mu);
          },
          variance: function variance(mu, sigma) {
            return (Math2.exp(sigma * sigma) - 1) * Math2.exp(2 * mu + sigma * sigma);
          }
        });
        jStat2.extend(jStat2.noncentralt, {
          pdf: function pdf(x2, dof, ncp) {
            var tol = 1e-14;
            if (Math2.abs(ncp) < tol)
              return jStat2.studentt.pdf(x2, dof);
            if (Math2.abs(x2) < tol) {
              return Math2.exp(jStat2.gammaln((dof + 1) / 2) - ncp * ncp / 2 - 0.5 * Math2.log(Math2.PI * dof) - jStat2.gammaln(dof / 2));
            }
            return dof / x2 * (jStat2.noncentralt.cdf(x2 * Math2.sqrt(1 + 2 / dof), dof + 2, ncp) - jStat2.noncentralt.cdf(x2, dof, ncp));
          },
          cdf: function cdf(x2, dof, ncp) {
            var tol = 1e-14;
            var min_iterations = 200;
            if (Math2.abs(ncp) < tol)
              return jStat2.studentt.cdf(x2, dof);
            var flip = false;
            if (x2 < 0) {
              flip = true;
              ncp = -ncp;
            }
            var prob = jStat2.normal.cdf(-ncp, 0, 1);
            var value = tol + 1;
            var lastvalue = value;
            var y = x2 * x2 / (x2 * x2 + dof);
            var j = 0;
            var p = Math2.exp(-ncp * ncp / 2);
            var q = Math2.exp(-ncp * ncp / 2 - 0.5 * Math2.log(2) - jStat2.gammaln(3 / 2)) * ncp;
            while (j < min_iterations || lastvalue > tol || value > tol) {
              lastvalue = value;
              if (j > 0) {
                p *= ncp * ncp / (2 * j);
                q *= ncp * ncp / (2 * (j + 1 / 2));
              }
              value = p * jStat2.beta.cdf(y, j + 0.5, dof / 2) + q * jStat2.beta.cdf(y, j + 1, dof / 2);
              prob += 0.5 * value;
              j++;
            }
            return flip ? 1 - prob : prob;
          }
        });
        jStat2.extend(jStat2.normal, {
          pdf: function pdf(x2, mean, std) {
            return Math2.exp(-0.5 * Math2.log(2 * Math2.PI) - Math2.log(std) - Math2.pow(x2 - mean, 2) / (2 * std * std));
          },
          cdf: function cdf(x2, mean, std) {
            return 0.5 * (1 + jStat2.erf((x2 - mean) / Math2.sqrt(2 * std * std)));
          },
          inv: function(p, mean, std) {
            return -1.4142135623730951 * std * jStat2.erfcinv(2 * p) + mean;
          },
          mean: function(mean) {
            return mean;
          },
          median: function median(mean) {
            return mean;
          },
          mode: function(mean) {
            return mean;
          },
          sample: function sample(mean, std) {
            return jStat2.randn() * std + mean;
          },
          variance: function(mean, std) {
            return std * std;
          }
        });
        jStat2.extend(jStat2.pareto, {
          pdf: function pdf(x2, scale, shape) {
            if (x2 < scale)
              return 0;
            return shape * Math2.pow(scale, shape) / Math2.pow(x2, shape + 1);
          },
          cdf: function cdf(x2, scale, shape) {
            if (x2 < scale)
              return 0;
            return 1 - Math2.pow(scale / x2, shape);
          },
          inv: function inv(p, scale, shape) {
            return scale / Math2.pow(1 - p, 1 / shape);
          },
          mean: function mean(scale, shape) {
            if (shape <= 1)
              return void 0;
            return shape * Math2.pow(scale, shape) / (shape - 1);
          },
          median: function median(scale, shape) {
            return scale * (shape * Math2.SQRT2);
          },
          mode: function mode(scale) {
            return scale;
          },
          variance: function(scale, shape) {
            if (shape <= 2)
              return void 0;
            return scale * scale * shape / (Math2.pow(shape - 1, 2) * (shape - 2));
          }
        });
        jStat2.extend(jStat2.studentt, {
          pdf: function pdf(x2, dof) {
            dof = dof > 1e100 ? 1e100 : dof;
            return 1 / (Math2.sqrt(dof) * jStat2.betafn(0.5, dof / 2)) * Math2.pow(1 + x2 * x2 / dof, -((dof + 1) / 2));
          },
          cdf: function cdf(x2, dof) {
            var dof2 = dof / 2;
            return jStat2.ibeta((x2 + Math2.sqrt(x2 * x2 + dof)) / (2 * Math2.sqrt(x2 * x2 + dof)), dof2, dof2);
          },
          inv: function(p, dof) {
            var x2 = jStat2.ibetainv(2 * Math2.min(p, 1 - p), 0.5 * dof, 0.5);
            x2 = Math2.sqrt(dof * (1 - x2) / x2);
            return p > 0.5 ? x2 : -x2;
          },
          mean: function mean(dof) {
            return dof > 1 ? 0 : void 0;
          },
          median: function median() {
            return 0;
          },
          mode: function mode() {
            return 0;
          },
          sample: function sample(dof) {
            return jStat2.randn() * Math2.sqrt(dof / (2 * jStat2.randg(dof / 2)));
          },
          variance: function variance(dof) {
            return dof > 2 ? dof / (dof - 2) : dof > 1 ? Infinity : void 0;
          }
        });
        jStat2.extend(jStat2.weibull, {
          pdf: function pdf(x2, scale, shape) {
            if (x2 < 0 || scale < 0 || shape < 0)
              return 0;
            return shape / scale * Math2.pow(x2 / scale, shape - 1) * Math2.exp(-Math2.pow(x2 / scale, shape));
          },
          cdf: function cdf(x2, scale, shape) {
            return x2 < 0 ? 0 : 1 - Math2.exp(-Math2.pow(x2 / scale, shape));
          },
          inv: function(p, scale, shape) {
            return scale * Math2.pow(-Math2.log(1 - p), 1 / shape);
          },
          mean: function(scale, shape) {
            return scale * jStat2.gammafn(1 + 1 / shape);
          },
          median: function median(scale, shape) {
            return scale * Math2.pow(Math2.log(2), 1 / shape);
          },
          mode: function mode(scale, shape) {
            if (shape <= 1)
              return 0;
            return scale * Math2.pow((shape - 1) / shape, 1 / shape);
          },
          sample: function sample(scale, shape) {
            return scale * Math2.pow(-Math2.log(jStat2._random_fn()), 1 / shape);
          },
          variance: function variance(scale, shape) {
            return scale * scale * jStat2.gammafn(1 + 2 / shape) - Math2.pow(jStat2.weibull.mean(scale, shape), 2);
          }
        });
        jStat2.extend(jStat2.uniform, {
          pdf: function pdf(x2, a, b) {
            return x2 < a || x2 > b ? 0 : 1 / (b - a);
          },
          cdf: function cdf(x2, a, b) {
            if (x2 < a)
              return 0;
            else if (x2 < b)
              return (x2 - a) / (b - a);
            return 1;
          },
          inv: function(p, a, b) {
            return a + p * (b - a);
          },
          mean: function mean(a, b) {
            return 0.5 * (a + b);
          },
          median: function median(a, b) {
            return jStat2.mean(a, b);
          },
          mode: function mode() {
            throw new Error("mode is not yet implemented");
          },
          sample: function sample(a, b) {
            return a / 2 + b / 2 + (b / 2 - a / 2) * (2 * jStat2._random_fn() - 1);
          },
          variance: function variance(a, b) {
            return Math2.pow(b - a, 2) / 12;
          }
        });
        function betinc(x2, a, b, eps) {
          var a0 = 0;
          var b0 = 1;
          var a1 = 1;
          var b1 = 1;
          var m9 = 0;
          var a2 = 0;
          var c9;
          while (Math2.abs((a1 - a2) / a1) > eps) {
            a2 = a1;
            c9 = -(a + m9) * (a + b + m9) * x2 / (a + 2 * m9) / (a + 2 * m9 + 1);
            a0 = a1 + c9 * a0;
            b0 = b1 + c9 * b0;
            m9 = m9 + 1;
            c9 = m9 * (b - m9) * x2 / (a + 2 * m9 - 1) / (a + 2 * m9);
            a1 = a0 + c9 * a1;
            b1 = b0 + c9 * b1;
            a0 = a0 / b1;
            b0 = b0 / b1;
            a1 = a1 / b1;
            b1 = 1;
          }
          return a1 / a;
        }
        jStat2.extend(jStat2.binomial, {
          pdf: function pdf(k, n, p) {
            return p === 0 || p === 1 ? n * p === k ? 1 : 0 : jStat2.combination(n, k) * Math2.pow(p, k) * Math2.pow(1 - p, n - k);
          },
          cdf: function cdf(x2, n, p) {
            var betacdf;
            var eps = 1e-10;
            if (x2 < 0)
              return 0;
            if (x2 >= n)
              return 1;
            if (p < 0 || p > 1 || n <= 0)
              return NaN;
            x2 = Math2.floor(x2);
            var z = p;
            var a = x2 + 1;
            var b = n - x2;
            var s = a + b;
            var bt = Math2.exp(jStat2.gammaln(s) - jStat2.gammaln(b) - jStat2.gammaln(a) + a * Math2.log(z) + b * Math2.log(1 - z));
            if (z < (a + 1) / (s + 2))
              betacdf = bt * betinc(z, a, b, eps);
            else
              betacdf = 1 - bt * betinc(1 - z, b, a, eps);
            return Math2.round((1 - betacdf) * (1 / eps)) / (1 / eps);
          }
        });
        jStat2.extend(jStat2.negbin, {
          pdf: function pdf(k, r, p) {
            if (k !== k >>> 0)
              return false;
            if (k < 0)
              return 0;
            return jStat2.combination(k + r - 1, r - 1) * Math2.pow(1 - p, k) * Math2.pow(p, r);
          },
          cdf: function cdf(x2, r, p) {
            var sum = 0, k = 0;
            if (x2 < 0) return 0;
            for (; k <= x2; k++) {
              sum += jStat2.negbin.pdf(k, r, p);
            }
            return sum;
          }
        });
        jStat2.extend(jStat2.hypgeom, {
          pdf: function pdf(k, N, m, n) {
            if (k !== k | 0) {
              return false;
            } else if (k < 0 || k < m - (N - n)) {
              return 0;
            } else if (k > n || k > m) {
              return 0;
            } else if (m * 2 > N) {
              if (n * 2 > N) {
                return jStat2.hypgeom.pdf(N - m - n + k, N, N - m, N - n);
              } else {
                return jStat2.hypgeom.pdf(n - k, N, N - m, n);
              }
            } else if (n * 2 > N) {
              return jStat2.hypgeom.pdf(m - k, N, m, N - n);
            } else if (m < n) {
              return jStat2.hypgeom.pdf(k, N, n, m);
            } else {
              var scaledPDF = 1;
              var samplesDone = 0;
              for (var i2 = 0; i2 < k; i2++) {
                while (scaledPDF > 1 && samplesDone < n) {
                  scaledPDF *= 1 - m / (N - samplesDone);
                  samplesDone++;
                }
                scaledPDF *= (n - i2) * (m - i2) / ((i2 + 1) * (N - m - n + i2 + 1));
              }
              for (; samplesDone < n; samplesDone++) {
                scaledPDF *= 1 - m / (N - samplesDone);
              }
              return Math2.min(1, Math2.max(0, scaledPDF));
            }
          },
          cdf: function cdf(x2, N, m, n) {
            if (x2 < 0 || x2 < m - (N - n)) {
              return 0;
            } else if (x2 >= n || x2 >= m) {
              return 1;
            } else if (m * 2 > N) {
              if (n * 2 > N) {
                return jStat2.hypgeom.cdf(N - m - n + x2, N, N - m, N - n);
              } else {
                return 1 - jStat2.hypgeom.cdf(n - x2 - 1, N, N - m, n);
              }
            } else if (n * 2 > N) {
              return 1 - jStat2.hypgeom.cdf(m - x2 - 1, N, m, N - n);
            } else if (m < n) {
              return jStat2.hypgeom.cdf(x2, N, n, m);
            } else {
              var scaledCDF = 1;
              var scaledPDF = 1;
              var samplesDone = 0;
              for (var i2 = 0; i2 < x2; i2++) {
                while (scaledCDF > 1 && samplesDone < n) {
                  var factor = 1 - m / (N - samplesDone);
                  scaledPDF *= factor;
                  scaledCDF *= factor;
                  samplesDone++;
                }
                scaledPDF *= (n - i2) * (m - i2) / ((i2 + 1) * (N - m - n + i2 + 1));
                scaledCDF += scaledPDF;
              }
              for (; samplesDone < n; samplesDone++) {
                scaledCDF *= 1 - m / (N - samplesDone);
              }
              return Math2.min(1, Math2.max(0, scaledCDF));
            }
          }
        });
        jStat2.extend(jStat2.poisson, {
          pdf: function pdf(k, l) {
            if (l < 0 || k % 1 !== 0 || k < 0) {
              return 0;
            }
            return Math2.pow(l, k) * Math2.exp(-l) / jStat2.factorial(k);
          },
          cdf: function cdf(x2, l) {
            var sumarr = [], k = 0;
            if (x2 < 0) return 0;
            for (; k <= x2; k++) {
              sumarr.push(jStat2.poisson.pdf(k, l));
            }
            return jStat2.sum(sumarr);
          },
          mean: function(l) {
            return l;
          },
          variance: function(l) {
            return l;
          },
          sampleSmall: function sampleSmall(l) {
            var p = 1, k = 0, L = Math2.exp(-l);
            do {
              k++;
              p *= jStat2._random_fn();
            } while (p > L);
            return k - 1;
          },
          sampleLarge: function sampleLarge(l) {
            var lam = l;
            var k;
            var U, V, slam, loglam, a, b, invalpha, vr, us;
            slam = Math2.sqrt(lam);
            loglam = Math2.log(lam);
            b = 0.931 + 2.53 * slam;
            a = -0.059 + 0.02483 * b;
            invalpha = 1.1239 + 1.1328 / (b - 3.4);
            vr = 0.9277 - 3.6224 / (b - 2);
            while (1) {
              U = Math2.random() - 0.5;
              V = Math2.random();
              us = 0.5 - Math2.abs(U);
              k = Math2.floor((2 * a / us + b) * U + lam + 0.43);
              if (us >= 0.07 && V <= vr) {
                return k;
              }
              if (k < 0 || us < 0.013 && V > us) {
                continue;
              }
              if (Math2.log(V) + Math2.log(invalpha) - Math2.log(a / (us * us) + b) <= -lam + k * loglam - jStat2.loggam(k + 1)) {
                return k;
              }
            }
          },
          sample: function sample(l) {
            if (l < 10)
              return this.sampleSmall(l);
            else
              return this.sampleLarge(l);
          }
        });
        jStat2.extend(jStat2.triangular, {
          pdf: function pdf(x2, a, b, c) {
            if (b <= a || c < a || c > b) {
              return NaN;
            } else {
              if (x2 < a || x2 > b) {
                return 0;
              } else if (x2 < c) {
                return 2 * (x2 - a) / ((b - a) * (c - a));
              } else if (x2 === c) {
                return 2 / (b - a);
              } else {
                return 2 * (b - x2) / ((b - a) * (b - c));
              }
            }
          },
          cdf: function cdf(x2, a, b, c) {
            if (b <= a || c < a || c > b)
              return NaN;
            if (x2 <= a)
              return 0;
            else if (x2 >= b)
              return 1;
            if (x2 <= c)
              return Math2.pow(x2 - a, 2) / ((b - a) * (c - a));
            else
              return 1 - Math2.pow(b - x2, 2) / ((b - a) * (b - c));
          },
          inv: function inv(p, a, b, c) {
            if (b <= a || c < a || c > b) {
              return NaN;
            } else {
              if (p <= (c - a) / (b - a)) {
                return a + (b - a) * Math2.sqrt(p * ((c - a) / (b - a)));
              } else {
                return a + (b - a) * (1 - Math2.sqrt((1 - p) * (1 - (c - a) / (b - a))));
              }
            }
          },
          mean: function mean(a, b, c) {
            return (a + b + c) / 3;
          },
          median: function median(a, b, c) {
            if (c <= (a + b) / 2) {
              return b - Math2.sqrt((b - a) * (b - c)) / Math2.sqrt(2);
            } else if (c > (a + b) / 2) {
              return a + Math2.sqrt((b - a) * (c - a)) / Math2.sqrt(2);
            }
          },
          mode: function mode(a, b, c) {
            return c;
          },
          sample: function sample(a, b, c) {
            var u = jStat2._random_fn();
            if (u < (c - a) / (b - a))
              return a + Math2.sqrt(u * (b - a) * (c - a));
            return b - Math2.sqrt((1 - u) * (b - a) * (b - c));
          },
          variance: function variance(a, b, c) {
            return (a * a + b * b + c * c - a * b - a * c - b * c) / 18;
          }
        });
        jStat2.extend(jStat2.arcsine, {
          pdf: function pdf(x2, a, b) {
            if (b <= a) return NaN;
            return x2 <= a || x2 >= b ? 0 : 2 / Math2.PI * Math2.pow(Math2.pow(b - a, 2) - Math2.pow(2 * x2 - a - b, 2), -0.5);
          },
          cdf: function cdf(x2, a, b) {
            if (x2 < a)
              return 0;
            else if (x2 < b)
              return 2 / Math2.PI * Math2.asin(Math2.sqrt((x2 - a) / (b - a)));
            return 1;
          },
          inv: function(p, a, b) {
            return a + (0.5 - 0.5 * Math2.cos(Math2.PI * p)) * (b - a);
          },
          mean: function mean(a, b) {
            if (b <= a) return NaN;
            return (a + b) / 2;
          },
          median: function median(a, b) {
            if (b <= a) return NaN;
            return (a + b) / 2;
          },
          mode: function mode() {
            throw new Error("mode is not yet implemented");
          },
          sample: function sample(a, b) {
            return (a + b) / 2 + (b - a) / 2 * Math2.sin(2 * Math2.PI * jStat2.uniform.sample(0, 1));
          },
          variance: function variance(a, b) {
            if (b <= a) return NaN;
            return Math2.pow(b - a, 2) / 8;
          }
        });
        function laplaceSign(x2) {
          return x2 / Math2.abs(x2);
        }
        jStat2.extend(jStat2.laplace, {
          pdf: function pdf(x2, mu, b) {
            return b <= 0 ? 0 : Math2.exp(-Math2.abs(x2 - mu) / b) / (2 * b);
          },
          cdf: function cdf(x2, mu, b) {
            if (b <= 0) {
              return 0;
            }
            if (x2 < mu) {
              return 0.5 * Math2.exp((x2 - mu) / b);
            } else {
              return 1 - 0.5 * Math2.exp(-(x2 - mu) / b);
            }
          },
          mean: function(mu) {
            return mu;
          },
          median: function(mu) {
            return mu;
          },
          mode: function(mu) {
            return mu;
          },
          variance: function(mu, b) {
            return 2 * b * b;
          },
          sample: function sample(mu, b) {
            var u = jStat2._random_fn() - 0.5;
            return mu - b * laplaceSign(u) * Math2.log(1 - 2 * Math2.abs(u));
          }
        });
        function tukeyWprob(w, rr, cc) {
          var nleg = 12;
          var ihalf = 6;
          var C1 = -30;
          var C2 = -50;
          var C3 = 60;
          var bb = 8;
          var wlar = 3;
          var wincr1 = 2;
          var wincr2 = 3;
          var xleg = [
            0.9815606342467192,
            0.9041172563704749,
            0.7699026741943047,
            0.5873179542866175,
            0.3678314989981802,
            0.1252334085114689
          ];
          var aleg = [
            0.04717533638651183,
            0.10693932599531843,
            0.16007832854334622,
            0.20316742672306592,
            0.2334925365383548,
            0.24914704581340277
          ];
          var qsqz = w * 0.5;
          if (qsqz >= bb)
            return 1;
          var pr_w = 2 * jStat2.normal.cdf(qsqz, 0, 1, 1, 0) - 1;
          if (pr_w >= Math2.exp(C2 / cc))
            pr_w = Math2.pow(pr_w, cc);
          else
            pr_w = 0;
          var wincr;
          if (w > wlar)
            wincr = wincr1;
          else
            wincr = wincr2;
          var blb = qsqz;
          var binc = (bb - qsqz) / wincr;
          var bub = blb + binc;
          var einsum = 0;
          var cc1 = cc - 1;
          for (var wi = 1; wi <= wincr; wi++) {
            var elsum = 0;
            var a = 0.5 * (bub + blb);
            var b = 0.5 * (bub - blb);
            for (var jj = 1; jj <= nleg; jj++) {
              var j, xx;
              if (ihalf < jj) {
                j = nleg - jj + 1;
                xx = xleg[j - 1];
              } else {
                j = jj;
                xx = -xleg[j - 1];
              }
              var c = b * xx;
              var ac = a + c;
              var qexpo = ac * ac;
              if (qexpo > C3)
                break;
              var pplus = 2 * jStat2.normal.cdf(ac, 0, 1, 1, 0);
              var pminus = 2 * jStat2.normal.cdf(ac, w, 1, 1, 0);
              var rinsum = pplus * 0.5 - pminus * 0.5;
              if (rinsum >= Math2.exp(C1 / cc1)) {
                rinsum = aleg[j - 1] * Math2.exp(-(0.5 * qexpo)) * Math2.pow(rinsum, cc1);
                elsum += rinsum;
              }
            }
            elsum *= 2 * b * cc / Math2.sqrt(2 * Math2.PI);
            einsum += elsum;
            blb = bub;
            bub += binc;
          }
          pr_w += einsum;
          if (pr_w <= Math2.exp(C1 / rr))
            return 0;
          pr_w = Math2.pow(pr_w, rr);
          if (pr_w >= 1)
            return 1;
          return pr_w;
        }
        function tukeyQinv(p, c, v) {
          var p0 = 0.322232421088;
          var q0 = 0.099348462606;
          var p1 = -1;
          var q1 = 0.588581570495;
          var p2 = -0.342242088547;
          var q2 = 0.531103462366;
          var p3 = -0.204231210125;
          var q3 = 0.10353775285;
          var p4 = -453642210148e-16;
          var q4 = 0.0038560700634;
          var c1 = 0.8832;
          var c2 = 0.2368;
          var c3 = 1.214;
          var c4 = 1.208;
          var c5 = 1.4142;
          var vmax = 120;
          var ps = 0.5 - 0.5 * p;
          var yi = Math2.sqrt(Math2.log(1 / (ps * ps)));
          var t = yi + ((((yi * p4 + p3) * yi + p2) * yi + p1) * yi + p0) / ((((yi * q4 + q3) * yi + q2) * yi + q1) * yi + q0);
          if (v < vmax) t += (t * t * t + t) / v / 4;
          var q = c1 - c2 * t;
          if (v < vmax) q += -c3 / v + c4 * t / v;
          return t * (q * Math2.log(c - 1) + c5);
        }
        jStat2.extend(jStat2.tukey, {
          cdf: function cdf(q, nmeans, df) {
            var rr = 1;
            var cc = nmeans;
            var nlegq = 16;
            var ihalfq = 8;
            var eps1 = -30;
            var eps2 = 1e-14;
            var dhaf = 100;
            var dquar = 800;
            var deigh = 5e3;
            var dlarg = 25e3;
            var ulen1 = 1;
            var ulen2 = 0.5;
            var ulen3 = 0.25;
            var ulen4 = 0.125;
            var xlegq = [
              0.9894009349916499,
              0.9445750230732326,
              0.8656312023878318,
              0.755404408355003,
              0.6178762444026438,
              0.45801677765722737,
              0.2816035507792589,
              0.09501250983763744
            ];
            var alegq = [
              0.027152459411754096,
              0.062253523938647894,
              0.09515851168249279,
              0.12462897125553388,
              0.14959598881657674,
              0.16915651939500254,
              0.18260341504492358,
              0.1894506104550685
            ];
            if (q <= 0)
              return 0;
            if (df < 2 || rr < 1 || cc < 2) return NaN;
            if (!Number.isFinite(q))
              return 1;
            if (df > dlarg)
              return tukeyWprob(q, rr, cc);
            var f2 = df * 0.5;
            var f2lf = f2 * Math2.log(df) - df * Math2.log(2) - jStat2.gammaln(f2);
            var f21 = f2 - 1;
            var ff4 = df * 0.25;
            var ulen;
            if (df <= dhaf) ulen = ulen1;
            else if (df <= dquar) ulen = ulen2;
            else if (df <= deigh) ulen = ulen3;
            else ulen = ulen4;
            f2lf += Math2.log(ulen);
            var ans = 0;
            for (var i2 = 1; i2 <= 50; i2++) {
              var otsum = 0;
              var twa1 = (2 * i2 - 1) * ulen;
              for (var jj = 1; jj <= nlegq; jj++) {
                var j, t1;
                if (ihalfq < jj) {
                  j = jj - ihalfq - 1;
                  t1 = f2lf + f21 * Math2.log(twa1 + xlegq[j] * ulen) - (xlegq[j] * ulen + twa1) * ff4;
                } else {
                  j = jj - 1;
                  t1 = f2lf + f21 * Math2.log(twa1 - xlegq[j] * ulen) + (xlegq[j] * ulen - twa1) * ff4;
                }
                var qsqz;
                if (t1 >= eps1) {
                  if (ihalfq < jj) {
                    qsqz = q * Math2.sqrt((xlegq[j] * ulen + twa1) * 0.5);
                  } else {
                    qsqz = q * Math2.sqrt((-(xlegq[j] * ulen) + twa1) * 0.5);
                  }
                  var wprb = tukeyWprob(qsqz, rr, cc);
                  var rotsum = wprb * alegq[j] * Math2.exp(t1);
                  otsum += rotsum;
                }
              }
              if (i2 * ulen >= 1 && otsum <= eps2)
                break;
              ans += otsum;
            }
            if (otsum > eps2) {
              throw new Error("tukey.cdf failed to converge");
            }
            if (ans > 1)
              ans = 1;
            return ans;
          },
          inv: function(p, nmeans, df) {
            var rr = 1;
            var cc = nmeans;
            var eps = 1e-4;
            var maxiter = 50;
            if (df < 2 || rr < 1 || cc < 2) return NaN;
            if (p < 0 || p > 1) return NaN;
            if (p === 0) return 0;
            if (p === 1) return Infinity;
            var x0 = tukeyQinv(p, cc, df);
            var valx0 = jStat2.tukey.cdf(x0, nmeans, df) - p;
            var x1;
            if (valx0 > 0)
              x1 = Math2.max(0, x0 - 1);
            else
              x1 = x0 + 1;
            var valx1 = jStat2.tukey.cdf(x1, nmeans, df) - p;
            var ans;
            for (var iter = 1; iter < maxiter; iter++) {
              ans = x1 - valx1 * (x1 - x0) / (valx1 - valx0);
              valx0 = valx1;
              x0 = x1;
              if (ans < 0) {
                ans = 0;
                valx1 = -p;
              }
              valx1 = jStat2.tukey.cdf(ans, nmeans, df) - p;
              x1 = ans;
              var xabs = Math2.abs(x1 - x0);
              if (xabs < eps)
                return ans;
            }
            throw new Error("tukey.inv failed to converge");
          }
        });
      })(jStat, Math);
      (function(jStat2, Math2) {
        var push = Array.prototype.push;
        var isArray = jStat2.utils.isArray;
        function isUsable(arg) {
          return isArray(arg) || arg instanceof jStat2;
        }
        jStat2.extend({
          // add a vector/matrix to a vector/matrix or scalar
          add: function add(arr, arg) {
            if (isUsable(arg)) {
              if (!isUsable(arg[0])) arg = [arg];
              return jStat2.map(arr, function(value, row, col) {
                return value + arg[row][col];
              });
            }
            return jStat2.map(arr, function(value) {
              return value + arg;
            });
          },
          // subtract a vector or scalar from the vector
          subtract: function subtract(arr, arg) {
            if (isUsable(arg)) {
              if (!isUsable(arg[0])) arg = [arg];
              return jStat2.map(arr, function(value, row, col) {
                return value - arg[row][col] || 0;
              });
            }
            return jStat2.map(arr, function(value) {
              return value - arg;
            });
          },
          // matrix division
          divide: function divide(arr, arg) {
            if (isUsable(arg)) {
              if (!isUsable(arg[0])) arg = [arg];
              return jStat2.multiply(arr, jStat2.inv(arg));
            }
            return jStat2.map(arr, function(value) {
              return value / arg;
            });
          },
          // matrix multiplication
          multiply: function multiply(arr, arg) {
            var row, col, nrescols, sum, nrow, ncol, res, rescols;
            if (arr.length === void 0 && arg.length === void 0) {
              return arr * arg;
            }
            nrow = arr.length, ncol = arr[0].length, res = jStat2.zeros(nrow, nrescols = isUsable(arg) ? arg[0].length : ncol), rescols = 0;
            if (isUsable(arg)) {
              for (; rescols < nrescols; rescols++) {
                for (row = 0; row < nrow; row++) {
                  sum = 0;
                  for (col = 0; col < ncol; col++)
                    sum += arr[row][col] * arg[col][rescols];
                  res[row][rescols] = sum;
                }
              }
              return nrow === 1 && rescols === 1 ? res[0][0] : res;
            }
            return jStat2.map(arr, function(value) {
              return value * arg;
            });
          },
          // outer([1,2,3],[4,5,6])
          // ===
          // [[1],[2],[3]] times [[4,5,6]]
          // ->
          // [[4,5,6],[8,10,12],[12,15,18]]
          outer: function outer(A, B) {
            return jStat2.multiply(A.map(function(t) {
              return [t];
            }), [B]);
          },
          // Returns the dot product of two matricies
          dot: function dot(arr, arg) {
            if (!isUsable(arr[0])) arr = [arr];
            if (!isUsable(arg[0])) arg = [arg];
            var left = arr[0].length === 1 && arr.length !== 1 ? jStat2.transpose(arr) : arr, right = arg[0].length === 1 && arg.length !== 1 ? jStat2.transpose(arg) : arg, res = [], row = 0, nrow = left.length, ncol = left[0].length, sum, col;
            for (; row < nrow; row++) {
              res[row] = [];
              sum = 0;
              for (col = 0; col < ncol; col++)
                sum += left[row][col] * right[row][col];
              res[row] = sum;
            }
            return res.length === 1 ? res[0] : res;
          },
          // raise every element by a scalar
          pow: function pow(arr, arg) {
            return jStat2.map(arr, function(value) {
              return Math2.pow(value, arg);
            });
          },
          // exponentiate every element
          exp: function exp(arr) {
            return jStat2.map(arr, function(value) {
              return Math2.exp(value);
            });
          },
          // generate the natural log of every element
          log: function exp(arr) {
            return jStat2.map(arr, function(value) {
              return Math2.log(value);
            });
          },
          // generate the absolute values of the vector
          abs: function abs(arr) {
            return jStat2.map(arr, function(value) {
              return Math2.abs(value);
            });
          },
          // computes the p-norm of the vector
          // In the case that a matrix is passed, uses the first row as the vector
          norm: function norm(arr, p) {
            var nnorm = 0, i2 = 0;
            if (isNaN(p)) p = 2;
            if (isUsable(arr[0])) arr = arr[0];
            for (; i2 < arr.length; i2++) {
              nnorm += Math2.pow(Math2.abs(arr[i2]), p);
            }
            return Math2.pow(nnorm, 1 / p);
          },
          // computes the angle between two vectors in rads
          // In case a matrix is passed, this uses the first row as the vector
          angle: function angle(arr, arg) {
            return Math2.acos(jStat2.dot(arr, arg) / (jStat2.norm(arr) * jStat2.norm(arg)));
          },
          // augment one matrix by another
          // Note: this function returns a matrix, not a jStat object
          aug: function aug(a, b) {
            var newarr = [];
            var i2;
            for (i2 = 0; i2 < a.length; i2++) {
              newarr.push(a[i2].slice());
            }
            for (i2 = 0; i2 < newarr.length; i2++) {
              push.apply(newarr[i2], b[i2]);
            }
            return newarr;
          },
          // The inv() function calculates the inverse of a matrix
          // Create the inverse by augmenting the matrix by the identity matrix of the
          // appropriate size, and then use G-J elimination on the augmented matrix.
          inv: function inv(a) {
            var rows = a.length;
            var cols = a[0].length;
            var b = jStat2.identity(rows, cols);
            var c = jStat2.gauss_jordan(a, b);
            var result = [];
            var i2 = 0;
            var j;
            for (; i2 < rows; i2++) {
              result[i2] = [];
              for (j = cols; j < c[0].length; j++)
                result[i2][j - cols] = c[i2][j];
            }
            return result;
          },
          // calculate the determinant of a matrix
          det: function det(a) {
            if (a.length === 2) {
              return a[0][0] * a[1][1] - a[0][1] * a[1][0];
            }
            var determinant = 0;
            for (var i2 = 0; i2 < a.length; i2++) {
              var submatrix = [];
              for (var row = 1; row < a.length; row++) {
                submatrix[row - 1] = [];
                for (var col = 0; col < a.length; col++) {
                  if (col < i2) {
                    submatrix[row - 1][col] = a[row][col];
                  } else if (col > i2) {
                    submatrix[row - 1][col - 1] = a[row][col];
                  }
                }
              }
              var sign = i2 % 2 ? -1 : 1;
              determinant += det(submatrix) * a[0][i2] * sign;
            }
            return determinant;
          },
          gauss_elimination: function gauss_elimination(a, b) {
            var i2 = 0, j = 0, n = a.length, m = a[0].length, factor = 1, sum = 0, x2 = [], maug, pivot, temp, k;
            a = jStat2.aug(a, b);
            maug = a[0].length;
            for (i2 = 0; i2 < n; i2++) {
              pivot = a[i2][i2];
              j = i2;
              for (k = i2 + 1; k < m; k++) {
                if (pivot < Math2.abs(a[k][i2])) {
                  pivot = a[k][i2];
                  j = k;
                }
              }
              if (j != i2) {
                for (k = 0; k < maug; k++) {
                  temp = a[i2][k];
                  a[i2][k] = a[j][k];
                  a[j][k] = temp;
                }
              }
              for (j = i2 + 1; j < n; j++) {
                factor = a[j][i2] / a[i2][i2];
                for (k = i2; k < maug; k++) {
                  a[j][k] = a[j][k] - factor * a[i2][k];
                }
              }
            }
            for (i2 = n - 1; i2 >= 0; i2--) {
              sum = 0;
              for (j = i2 + 1; j <= n - 1; j++) {
                sum = sum + x2[j] * a[i2][j];
              }
              x2[i2] = (a[i2][maug - 1] - sum) / a[i2][i2];
            }
            return x2;
          },
          gauss_jordan: function gauss_jordan(a, b) {
            var m = jStat2.aug(a, b);
            var h = m.length;
            var w = m[0].length;
            var c = 0;
            var x2, y, y2;
            for (y = 0; y < h; y++) {
              var maxrow = y;
              for (y2 = y + 1; y2 < h; y2++) {
                if (Math2.abs(m[y2][y]) > Math2.abs(m[maxrow][y]))
                  maxrow = y2;
              }
              var tmp = m[y];
              m[y] = m[maxrow];
              m[maxrow] = tmp;
              for (y2 = y + 1; y2 < h; y2++) {
                c = m[y2][y] / m[y][y];
                for (x2 = y; x2 < w; x2++) {
                  m[y2][x2] -= m[y][x2] * c;
                }
              }
            }
            for (y = h - 1; y >= 0; y--) {
              c = m[y][y];
              for (y2 = 0; y2 < y; y2++) {
                for (x2 = w - 1; x2 > y - 1; x2--) {
                  m[y2][x2] -= m[y][x2] * m[y2][y] / c;
                }
              }
              m[y][y] /= c;
              for (x2 = h; x2 < w; x2++) {
                m[y][x2] /= c;
              }
            }
            return m;
          },
          // solve equation
          // Ax=b
          // A is upper triangular matrix
          // A=[[1,2,3],[0,4,5],[0,6,7]]
          // b=[1,2,3]
          // triaUpSolve(A,b) // -> [2.666,0.1666,1.666]
          // if you use matrix style
          // A=[[1,2,3],[0,4,5],[0,6,7]]
          // b=[[1],[2],[3]]
          // will return [[2.666],[0.1666],[1.666]]
          triaUpSolve: function triaUpSolve(A, b) {
            var size = A[0].length;
            var x2 = jStat2.zeros(1, size)[0];
            var parts;
            var matrix_mode = false;
            if (b[0].length != void 0) {
              b = b.map(function(i2) {
                return i2[0];
              });
              matrix_mode = true;
            }
            jStat2.arange(size - 1, -1, -1).forEach(function(i2) {
              parts = jStat2.arange(i2 + 1, size).map(function(j) {
                return x2[j] * A[i2][j];
              });
              x2[i2] = (b[i2] - jStat2.sum(parts)) / A[i2][i2];
            });
            if (matrix_mode)
              return x2.map(function(i2) {
                return [i2];
              });
            return x2;
          },
          triaLowSolve: function triaLowSolve(A, b) {
            var size = A[0].length;
            var x2 = jStat2.zeros(1, size)[0];
            var parts;
            var matrix_mode = false;
            if (b[0].length != void 0) {
              b = b.map(function(i2) {
                return i2[0];
              });
              matrix_mode = true;
            }
            jStat2.arange(size).forEach(function(i2) {
              parts = jStat2.arange(i2).map(function(j) {
                return A[i2][j] * x2[j];
              });
              x2[i2] = (b[i2] - jStat2.sum(parts)) / A[i2][i2];
            });
            if (matrix_mode)
              return x2.map(function(i2) {
                return [i2];
              });
            return x2;
          },
          // A -> [L,U]
          // A=LU
          // L is lower triangular matrix
          // U is upper triangular matrix
          lu: function lu(A) {
            var size = A.length;
            var L = jStat2.identity(size);
            var R = jStat2.zeros(A.length, A[0].length);
            var parts;
            jStat2.arange(size).forEach(function(t) {
              R[0][t] = A[0][t];
            });
            jStat2.arange(1, size).forEach(function(l) {
              jStat2.arange(l).forEach(function(i2) {
                parts = jStat2.arange(i2).map(function(jj) {
                  return L[l][jj] * R[jj][i2];
                });
                L[l][i2] = (A[l][i2] - jStat2.sum(parts)) / R[i2][i2];
              });
              jStat2.arange(l, size).forEach(function(j) {
                parts = jStat2.arange(l).map(function(jj) {
                  return L[l][jj] * R[jj][j];
                });
                R[l][j] = A[parts.length][j] - jStat2.sum(parts);
              });
            });
            return [L, R];
          },
          // A -> T
          // A=TT'
          // T is lower triangular matrix
          cholesky: function cholesky(A) {
            var size = A.length;
            var T = jStat2.zeros(A.length, A[0].length);
            var parts;
            jStat2.arange(size).forEach(function(i2) {
              parts = jStat2.arange(i2).map(function(t) {
                return Math2.pow(T[i2][t], 2);
              });
              T[i2][i2] = Math2.sqrt(A[i2][i2] - jStat2.sum(parts));
              jStat2.arange(i2 + 1, size).forEach(function(j) {
                parts = jStat2.arange(i2).map(function(t) {
                  return T[i2][t] * T[j][t];
                });
                T[j][i2] = (A[i2][j] - jStat2.sum(parts)) / T[i2][i2];
              });
            });
            return T;
          },
          gauss_jacobi: function gauss_jacobi(a, b, x2, r) {
            var i2 = 0;
            var j = 0;
            var n = a.length;
            var l = [];
            var u = [];
            var d = [];
            var xv, c, h, xk;
            for (; i2 < n; i2++) {
              l[i2] = [];
              u[i2] = [];
              d[i2] = [];
              for (j = 0; j < n; j++) {
                if (i2 > j) {
                  l[i2][j] = a[i2][j];
                  u[i2][j] = d[i2][j] = 0;
                } else if (i2 < j) {
                  u[i2][j] = a[i2][j];
                  l[i2][j] = d[i2][j] = 0;
                } else {
                  d[i2][j] = a[i2][j];
                  l[i2][j] = u[i2][j] = 0;
                }
              }
            }
            h = jStat2.multiply(jStat2.multiply(jStat2.inv(d), jStat2.add(l, u)), -1);
            c = jStat2.multiply(jStat2.inv(d), b);
            xv = x2;
            xk = jStat2.add(jStat2.multiply(h, x2), c);
            i2 = 2;
            while (Math2.abs(jStat2.norm(jStat2.subtract(xk, xv))) > r) {
              xv = xk;
              xk = jStat2.add(jStat2.multiply(h, xv), c);
              i2++;
            }
            return xk;
          },
          gauss_seidel: function gauss_seidel(a, b, x2, r) {
            var i2 = 0;
            var n = a.length;
            var l = [];
            var u = [];
            var d = [];
            var j, xv, c, h, xk;
            for (; i2 < n; i2++) {
              l[i2] = [];
              u[i2] = [];
              d[i2] = [];
              for (j = 0; j < n; j++) {
                if (i2 > j) {
                  l[i2][j] = a[i2][j];
                  u[i2][j] = d[i2][j] = 0;
                } else if (i2 < j) {
                  u[i2][j] = a[i2][j];
                  l[i2][j] = d[i2][j] = 0;
                } else {
                  d[i2][j] = a[i2][j];
                  l[i2][j] = u[i2][j] = 0;
                }
              }
            }
            h = jStat2.multiply(jStat2.multiply(jStat2.inv(jStat2.add(d, l)), u), -1);
            c = jStat2.multiply(jStat2.inv(jStat2.add(d, l)), b);
            xv = x2;
            xk = jStat2.add(jStat2.multiply(h, x2), c);
            i2 = 2;
            while (Math2.abs(jStat2.norm(jStat2.subtract(xk, xv))) > r) {
              xv = xk;
              xk = jStat2.add(jStat2.multiply(h, xv), c);
              i2 = i2 + 1;
            }
            return xk;
          },
          SOR: function SOR(a, b, x2, r, w) {
            var i2 = 0;
            var n = a.length;
            var l = [];
            var u = [];
            var d = [];
            var j, xv, c, h, xk;
            for (; i2 < n; i2++) {
              l[i2] = [];
              u[i2] = [];
              d[i2] = [];
              for (j = 0; j < n; j++) {
                if (i2 > j) {
                  l[i2][j] = a[i2][j];
                  u[i2][j] = d[i2][j] = 0;
                } else if (i2 < j) {
                  u[i2][j] = a[i2][j];
                  l[i2][j] = d[i2][j] = 0;
                } else {
                  d[i2][j] = a[i2][j];
                  l[i2][j] = u[i2][j] = 0;
                }
              }
            }
            h = jStat2.multiply(
              jStat2.inv(jStat2.add(d, jStat2.multiply(l, w))),
              jStat2.subtract(
                jStat2.multiply(d, 1 - w),
                jStat2.multiply(u, w)
              )
            );
            c = jStat2.multiply(jStat2.multiply(jStat2.inv(jStat2.add(
              d,
              jStat2.multiply(l, w)
            )), b), w);
            xv = x2;
            xk = jStat2.add(jStat2.multiply(h, x2), c);
            i2 = 2;
            while (Math2.abs(jStat2.norm(jStat2.subtract(xk, xv))) > r) {
              xv = xk;
              xk = jStat2.add(jStat2.multiply(h, xv), c);
              i2++;
            }
            return xk;
          },
          householder: function householder(a) {
            var m = a.length;
            var n = a[0].length;
            var i2 = 0;
            var w = [];
            var p = [];
            var alpha, r, k, j, factor;
            for (; i2 < m - 1; i2++) {
              alpha = 0;
              for (j = i2 + 1; j < n; j++)
                alpha += a[j][i2] * a[j][i2];
              factor = a[i2 + 1][i2] > 0 ? -1 : 1;
              alpha = factor * Math2.sqrt(alpha);
              r = Math2.sqrt((alpha * alpha - a[i2 + 1][i2] * alpha) / 2);
              w = jStat2.zeros(m, 1);
              w[i2 + 1][0] = (a[i2 + 1][i2] - alpha) / (2 * r);
              for (k = i2 + 2; k < m; k++) w[k][0] = a[k][i2] / (2 * r);
              p = jStat2.subtract(
                jStat2.identity(m, n),
                jStat2.multiply(jStat2.multiply(w, jStat2.transpose(w)), 2)
              );
              a = jStat2.multiply(p, jStat2.multiply(a, p));
            }
            return a;
          },
          // A -> [Q,R]
          // Q is orthogonal matrix
          // R is upper triangular
          QR: (function() {
            var sum = jStat2.sum;
            var range = jStat2.arange;
            function qr2(x2) {
              var n = x2.length;
              var p = x2[0].length;
              var r = jStat2.zeros(p, p);
              x2 = jStat2.copy(x2);
              var i2, j, k;
              for (j = 0; j < p; j++) {
                r[j][j] = Math2.sqrt(sum(range(n).map(function(i3) {
                  return x2[i3][j] * x2[i3][j];
                })));
                for (i2 = 0; i2 < n; i2++) {
                  x2[i2][j] = x2[i2][j] / r[j][j];
                }
                for (k = j + 1; k < p; k++) {
                  r[j][k] = sum(range(n).map(function(i3) {
                    return x2[i3][j] * x2[i3][k];
                  }));
                  for (i2 = 0; i2 < n; i2++) {
                    x2[i2][k] = x2[i2][k] - x2[i2][j] * r[j][k];
                  }
                }
              }
              return [x2, r];
            }
            return qr2;
          })(),
          lstsq: /* @__PURE__ */ (function() {
            function R_I(A) {
              A = jStat2.copy(A);
              var size = A.length;
              var I = jStat2.identity(size);
              jStat2.arange(size - 1, -1, -1).forEach(function(i2) {
                jStat2.sliceAssign(
                  I,
                  { row: i2 },
                  jStat2.divide(jStat2.slice(I, { row: i2 }), A[i2][i2])
                );
                jStat2.sliceAssign(
                  A,
                  { row: i2 },
                  jStat2.divide(jStat2.slice(A, { row: i2 }), A[i2][i2])
                );
                jStat2.arange(i2).forEach(function(j) {
                  var c = jStat2.multiply(A[j][i2], -1);
                  var Aj = jStat2.slice(A, { row: j });
                  var cAi = jStat2.multiply(jStat2.slice(A, { row: i2 }), c);
                  jStat2.sliceAssign(A, { row: j }, jStat2.add(Aj, cAi));
                  var Ij = jStat2.slice(I, { row: j });
                  var cIi = jStat2.multiply(jStat2.slice(I, { row: i2 }), c);
                  jStat2.sliceAssign(I, { row: j }, jStat2.add(Ij, cIi));
                });
              });
              return I;
            }
            function qr_solve(A, b) {
              var array_mode = false;
              if (b[0].length === void 0) {
                b = b.map(function(x3) {
                  return [x3];
                });
                array_mode = true;
              }
              var QR = jStat2.QR(A);
              var Q = QR[0];
              var R = QR[1];
              var attrs = A[0].length;
              var Q1 = jStat2.slice(Q, { col: { end: attrs } });
              var R1 = jStat2.slice(R, { row: { end: attrs } });
              var RI = R_I(R1);
              var Q2 = jStat2.transpose(Q1);
              if (Q2[0].length === void 0) {
                Q2 = [Q2];
              }
              var x2 = jStat2.multiply(jStat2.multiply(RI, Q2), b);
              if (x2.length === void 0) {
                x2 = [[x2]];
              }
              if (array_mode)
                return x2.map(function(i2) {
                  return i2[0];
                });
              return x2;
            }
            return qr_solve;
          })(),
          jacobi: function jacobi(a) {
            var condition = 1;
            var n = a.length;
            var e = jStat2.identity(n, n);
            var ev = [];
            var b, i2, j, p, q, maxim, theta, s;
            while (condition === 1) {
              maxim = a[0][1];
              p = 0;
              q = 1;
              for (i2 = 0; i2 < n; i2++) {
                for (j = 0; j < n; j++) {
                  if (i2 != j) {
                    if (maxim < Math2.abs(a[i2][j])) {
                      maxim = Math2.abs(a[i2][j]);
                      p = i2;
                      q = j;
                    }
                  }
                }
              }
              if (a[p][p] === a[q][q])
                theta = a[p][q] > 0 ? Math2.PI / 4 : -Math2.PI / 4;
              else
                theta = Math2.atan(2 * a[p][q] / (a[p][p] - a[q][q])) / 2;
              s = jStat2.identity(n, n);
              s[p][p] = Math2.cos(theta);
              s[p][q] = -Math2.sin(theta);
              s[q][p] = Math2.sin(theta);
              s[q][q] = Math2.cos(theta);
              e = jStat2.multiply(e, s);
              b = jStat2.multiply(jStat2.multiply(jStat2.inv(s), a), s);
              a = b;
              condition = 0;
              for (i2 = 1; i2 < n; i2++) {
                for (j = 1; j < n; j++) {
                  if (i2 != j && Math2.abs(a[i2][j]) > 1e-3) {
                    condition = 1;
                  }
                }
              }
            }
            for (i2 = 0; i2 < n; i2++) ev.push(a[i2][i2]);
            return [e, ev];
          },
          rungekutta: function rungekutta(f, h, p, t_j, u_j, order) {
            var k1, k2, u_j1, k3, k4;
            if (order === 2) {
              while (t_j <= p) {
                k1 = h * f(t_j, u_j);
                k2 = h * f(t_j + h, u_j + k1);
                u_j1 = u_j + (k1 + k2) / 2;
                u_j = u_j1;
                t_j = t_j + h;
              }
            }
            if (order === 4) {
              while (t_j <= p) {
                k1 = h * f(t_j, u_j);
                k2 = h * f(t_j + h / 2, u_j + k1 / 2);
                k3 = h * f(t_j + h / 2, u_j + k2 / 2);
                k4 = h * f(t_j + h, u_j + k3);
                u_j1 = u_j + (k1 + 2 * k2 + 2 * k3 + k4) / 6;
                u_j = u_j1;
                t_j = t_j + h;
              }
            }
            return u_j;
          },
          romberg: function romberg(f, a, b, order) {
            var i2 = 0;
            var h = (b - a) / 2;
            var x2 = [];
            var h1 = [];
            var g = [];
            var m, a1, j, k, I;
            while (i2 < order / 2) {
              I = f(a);
              for (j = a, k = 0; j <= b; j = j + h, k++) x2[k] = j;
              m = x2.length;
              for (j = 1; j < m - 1; j++) {
                I += (j % 2 !== 0 ? 4 : 2) * f(x2[j]);
              }
              I = h / 3 * (I + f(b));
              g[i2] = I;
              h /= 2;
              i2++;
            }
            a1 = g.length;
            m = 1;
            while (a1 !== 1) {
              for (j = 0; j < a1 - 1; j++)
                h1[j] = (Math2.pow(4, m) * g[j + 1] - g[j]) / (Math2.pow(4, m) - 1);
              a1 = h1.length;
              g = h1;
              h1 = [];
              m++;
            }
            return g;
          },
          richardson: function richardson(X, f, x2, h) {
            function pos(X2, x3) {
              var i3 = 0;
              var n = X2.length;
              var p;
              for (; i3 < n; i3++)
                if (X2[i3] === x3) p = i3;
              return p;
            }
            var h_min = Math2.abs(x2 - X[pos(X, x2) + 1]);
            var i2 = 0;
            var g = [];
            var h1 = [];
            var y1, y2, m, a, j;
            while (h >= h_min) {
              y1 = pos(X, x2 + h);
              y2 = pos(X, x2);
              g[i2] = (f[y1] - 2 * f[y2] + f[2 * y2 - y1]) / (h * h);
              h /= 2;
              i2++;
            }
            a = g.length;
            m = 1;
            while (a != 1) {
              for (j = 0; j < a - 1; j++)
                h1[j] = (Math2.pow(4, m) * g[j + 1] - g[j]) / (Math2.pow(4, m) - 1);
              a = h1.length;
              g = h1;
              h1 = [];
              m++;
            }
            return g;
          },
          simpson: function simpson(f, a, b, n) {
            var h = (b - a) / n;
            var I = f(a);
            var x2 = [];
            var j = a;
            var k = 0;
            var i2 = 1;
            var m;
            for (; j <= b; j = j + h, k++)
              x2[k] = j;
            m = x2.length;
            for (; i2 < m - 1; i2++) {
              I += (i2 % 2 !== 0 ? 4 : 2) * f(x2[i2]);
            }
            return h / 3 * (I + f(b));
          },
          hermite: function hermite(X, F, dF, value) {
            var n = X.length;
            var p = 0;
            var i2 = 0;
            var l = [];
            var dl = [];
            var A = [];
            var B = [];
            var j;
            for (; i2 < n; i2++) {
              l[i2] = 1;
              for (j = 0; j < n; j++) {
                if (i2 != j) l[i2] *= (value - X[j]) / (X[i2] - X[j]);
              }
              dl[i2] = 0;
              for (j = 0; j < n; j++) {
                if (i2 != j) dl[i2] += 1 / (X[i2] - X[j]);
              }
              A[i2] = (1 - 2 * (value - X[i2]) * dl[i2]) * (l[i2] * l[i2]);
              B[i2] = (value - X[i2]) * (l[i2] * l[i2]);
              p += A[i2] * F[i2] + B[i2] * dF[i2];
            }
            return p;
          },
          lagrange: function lagrange(X, F, value) {
            var p = 0;
            var i2 = 0;
            var j, l;
            var n = X.length;
            for (; i2 < n; i2++) {
              l = F[i2];
              for (j = 0; j < n; j++) {
                if (i2 != j) l *= (value - X[j]) / (X[i2] - X[j]);
              }
              p += l;
            }
            return p;
          },
          cubic_spline: function cubic_spline(X, F, value) {
            var n = X.length;
            var i2 = 0, j;
            var A = [];
            var B = [];
            var alpha = [];
            var c = [];
            var h = [];
            var b = [];
            var d = [];
            for (; i2 < n - 1; i2++)
              h[i2] = X[i2 + 1] - X[i2];
            alpha[0] = 0;
            for (i2 = 1; i2 < n - 1; i2++) {
              alpha[i2] = 3 / h[i2] * (F[i2 + 1] - F[i2]) - 3 / h[i2 - 1] * (F[i2] - F[i2 - 1]);
            }
            for (i2 = 1; i2 < n - 1; i2++) {
              A[i2] = [];
              B[i2] = [];
              A[i2][i2 - 1] = h[i2 - 1];
              A[i2][i2] = 2 * (h[i2 - 1] + h[i2]);
              A[i2][i2 + 1] = h[i2];
              B[i2][0] = alpha[i2];
            }
            c = jStat2.multiply(jStat2.inv(A), B);
            for (j = 0; j < n - 1; j++) {
              b[j] = (F[j + 1] - F[j]) / h[j] - h[j] * (c[j + 1][0] + 2 * c[j][0]) / 3;
              d[j] = (c[j + 1][0] - c[j][0]) / (3 * h[j]);
            }
            for (j = 0; j < n; j++) {
              if (X[j] > value) break;
            }
            j -= 1;
            return F[j] + (value - X[j]) * b[j] + jStat2.sq(value - X[j]) * c[j] + (value - X[j]) * jStat2.sq(value - X[j]) * d[j];
          },
          gauss_quadrature: function gauss_quadrature() {
            throw new Error("gauss_quadrature not yet implemented");
          },
          PCA: function PCA(X) {
            var m = X.length;
            var n = X[0].length;
            var i2 = 0;
            var j, temp1;
            var u = [];
            var D = [];
            var result = [];
            var temp2 = [];
            var Y = [];
            var Bt = [];
            var B = [];
            var C = [];
            var V = [];
            var Vt = [];
            for (i2 = 0; i2 < m; i2++) {
              u[i2] = jStat2.sum(X[i2]) / n;
            }
            for (i2 = 0; i2 < n; i2++) {
              B[i2] = [];
              for (j = 0; j < m; j++) {
                B[i2][j] = X[j][i2] - u[j];
              }
            }
            B = jStat2.transpose(B);
            for (i2 = 0; i2 < m; i2++) {
              C[i2] = [];
              for (j = 0; j < m; j++) {
                C[i2][j] = jStat2.dot([B[i2]], [B[j]]) / (n - 1);
              }
            }
            result = jStat2.jacobi(C);
            V = result[0];
            D = result[1];
            Vt = jStat2.transpose(V);
            for (i2 = 0; i2 < D.length; i2++) {
              for (j = i2; j < D.length; j++) {
                if (D[i2] < D[j]) {
                  temp1 = D[i2];
                  D[i2] = D[j];
                  D[j] = temp1;
                  temp2 = Vt[i2];
                  Vt[i2] = Vt[j];
                  Vt[j] = temp2;
                }
              }
            }
            Bt = jStat2.transpose(B);
            for (i2 = 0; i2 < m; i2++) {
              Y[i2] = [];
              for (j = 0; j < Bt.length; j++) {
                Y[i2][j] = jStat2.dot([Vt[i2]], [Bt[j]]);
              }
            }
            return [X, D, Vt, Y];
          }
        });
        (function(funcs) {
          for (var i2 = 0; i2 < funcs.length; i2++) (function(passfunc) {
            jStat2.fn[passfunc] = function(arg, func) {
              var tmpthis = this;
              if (func) {
                setTimeout(function() {
                  func.call(tmpthis, jStat2.fn[passfunc].call(tmpthis, arg));
                }, 15);
                return this;
              }
              if (typeof jStat2[passfunc](this, arg) === "number")
                return jStat2[passfunc](this, arg);
              else
                return jStat2(jStat2[passfunc](this, arg));
            };
          })(funcs[i2]);
        })("add divide multiply subtract dot pow exp log abs norm angle".split(" "));
      })(jStat, Math);
      (function(jStat2, Math2) {
        var slice = [].slice;
        var isNumber = jStat2.utils.isNumber;
        var isArray = jStat2.utils.isArray;
        jStat2.extend({
          // 2 different parameter lists:
          // (value, mean, sd)
          // (value, array, flag)
          zscore: function zscore() {
            var args = slice.call(arguments);
            if (isNumber(args[1])) {
              return (args[0] - args[1]) / args[2];
            }
            return (args[0] - jStat2.mean(args[1])) / jStat2.stdev(args[1], args[2]);
          },
          // 3 different paramter lists:
          // (value, mean, sd, sides)
          // (zscore, sides)
          // (value, array, sides, flag)
          ztest: function ztest() {
            var args = slice.call(arguments);
            var z;
            if (isArray(args[1])) {
              z = jStat2.zscore(args[0], args[1], args[3]);
              return args[2] === 1 ? jStat2.normal.cdf(-Math2.abs(z), 0, 1) : jStat2.normal.cdf(-Math2.abs(z), 0, 1) * 2;
            } else {
              if (args.length > 2) {
                z = jStat2.zscore(args[0], args[1], args[2]);
                return args[3] === 1 ? jStat2.normal.cdf(-Math2.abs(z), 0, 1) : jStat2.normal.cdf(-Math2.abs(z), 0, 1) * 2;
              } else {
                z = args[0];
                return args[1] === 1 ? jStat2.normal.cdf(-Math2.abs(z), 0, 1) : jStat2.normal.cdf(-Math2.abs(z), 0, 1) * 2;
              }
            }
          }
        });
        jStat2.extend(jStat2.fn, {
          zscore: function zscore(value, flag) {
            return (value - this.mean()) / this.stdev(flag);
          },
          ztest: function ztest(value, sides2, flag) {
            var zscore = Math2.abs(this.zscore(value, flag));
            return sides2 === 1 ? jStat2.normal.cdf(-zscore, 0, 1) : jStat2.normal.cdf(-zscore, 0, 1) * 2;
          }
        });
        jStat2.extend({
          // 2 parameter lists
          // (value, mean, sd, n)
          // (value, array)
          tscore: function tscore() {
            var args = slice.call(arguments);
            return args.length === 4 ? (args[0] - args[1]) / (args[2] / Math2.sqrt(args[3])) : (args[0] - jStat2.mean(args[1])) / (jStat2.stdev(args[1], true) / Math2.sqrt(args[1].length));
          },
          // 3 different paramter lists:
          // (value, mean, sd, n, sides)
          // (tscore, n, sides)
          // (value, array, sides)
          ttest: function ttest() {
            var args = slice.call(arguments);
            var tscore;
            if (args.length === 5) {
              tscore = Math2.abs(jStat2.tscore(args[0], args[1], args[2], args[3]));
              return args[4] === 1 ? jStat2.studentt.cdf(-tscore, args[3] - 1) : jStat2.studentt.cdf(-tscore, args[3] - 1) * 2;
            }
            if (isNumber(args[1])) {
              tscore = Math2.abs(args[0]);
              return args[2] == 1 ? jStat2.studentt.cdf(-tscore, args[1] - 1) : jStat2.studentt.cdf(-tscore, args[1] - 1) * 2;
            }
            tscore = Math2.abs(jStat2.tscore(args[0], args[1]));
            return args[2] == 1 ? jStat2.studentt.cdf(-tscore, args[1].length - 1) : jStat2.studentt.cdf(-tscore, args[1].length - 1) * 2;
          }
        });
        jStat2.extend(jStat2.fn, {
          tscore: function tscore(value) {
            return (value - this.mean()) / (this.stdev(true) / Math2.sqrt(this.cols()));
          },
          ttest: function ttest(value, sides2) {
            return sides2 === 1 ? 1 - jStat2.studentt.cdf(Math2.abs(this.tscore(value)), this.cols() - 1) : jStat2.studentt.cdf(-Math2.abs(this.tscore(value)), this.cols() - 1) * 2;
          }
        });
        jStat2.extend({
          // Paramter list is as follows:
          // (array1, array2, array3, ...)
          // or it is an array of arrays
          // array of arrays conversion
          anovafscore: function anovafscore() {
            var args = slice.call(arguments), expVar, sample, sampMean, sampSampMean, tmpargs, unexpVar, i2, j;
            if (args.length === 1) {
              tmpargs = new Array(args[0].length);
              for (i2 = 0; i2 < args[0].length; i2++) {
                tmpargs[i2] = args[0][i2];
              }
              args = tmpargs;
            }
            sample = new Array();
            for (i2 = 0; i2 < args.length; i2++) {
              sample = sample.concat(args[i2]);
            }
            sampMean = jStat2.mean(sample);
            expVar = 0;
            for (i2 = 0; i2 < args.length; i2++) {
              expVar = expVar + args[i2].length * Math2.pow(jStat2.mean(args[i2]) - sampMean, 2);
            }
            expVar /= args.length - 1;
            unexpVar = 0;
            for (i2 = 0; i2 < args.length; i2++) {
              sampSampMean = jStat2.mean(args[i2]);
              for (j = 0; j < args[i2].length; j++) {
                unexpVar += Math2.pow(args[i2][j] - sampSampMean, 2);
              }
            }
            unexpVar /= sample.length - args.length;
            return expVar / unexpVar;
          },
          // 2 different paramter setups
          // (array1, array2, array3, ...)
          // (anovafscore, df1, df2)
          anovaftest: function anovaftest() {
            var args = slice.call(arguments), df1, df2, n, i2;
            if (isNumber(args[0])) {
              return 1 - jStat2.centralF.cdf(args[0], args[1], args[2]);
            }
            var anovafscore = jStat2.anovafscore(args);
            df1 = args.length - 1;
            n = 0;
            for (i2 = 0; i2 < args.length; i2++) {
              n = n + args[i2].length;
            }
            df2 = n - df1 - 1;
            return 1 - jStat2.centralF.cdf(anovafscore, df1, df2);
          },
          ftest: function ftest(fscore, df1, df2) {
            return 1 - jStat2.centralF.cdf(fscore, df1, df2);
          }
        });
        jStat2.extend(jStat2.fn, {
          anovafscore: function anovafscore() {
            return jStat2.anovafscore(this.toArray());
          },
          anovaftes: function anovaftes() {
            var n = 0;
            var i2;
            for (i2 = 0; i2 < this.length; i2++) {
              n = n + this[i2].length;
            }
            return jStat2.ftest(this.anovafscore(), this.length - 1, n - this.length);
          }
        });
        jStat2.extend({
          // 2 parameter lists
          // (mean1, mean2, n1, n2, sd)
          // (array1, array2, sd)
          qscore: function qscore() {
            var args = slice.call(arguments);
            var mean1, mean2, n1, n2, sd;
            if (isNumber(args[0])) {
              mean1 = args[0];
              mean2 = args[1];
              n1 = args[2];
              n2 = args[3];
              sd = args[4];
            } else {
              mean1 = jStat2.mean(args[0]);
              mean2 = jStat2.mean(args[1]);
              n1 = args[0].length;
              n2 = args[1].length;
              sd = args[2];
            }
            return Math2.abs(mean1 - mean2) / (sd * Math2.sqrt((1 / n1 + 1 / n2) / 2));
          },
          // 3 different parameter lists:
          // (qscore, n, k)
          // (mean1, mean2, n1, n2, sd, n, k)
          // (array1, array2, sd, n, k)
          qtest: function qtest() {
            var args = slice.call(arguments);
            var qscore;
            if (args.length === 3) {
              qscore = args[0];
              args = args.slice(1);
            } else if (args.length === 7) {
              qscore = jStat2.qscore(args[0], args[1], args[2], args[3], args[4]);
              args = args.slice(5);
            } else {
              qscore = jStat2.qscore(args[0], args[1], args[2]);
              args = args.slice(3);
            }
            var n = args[0];
            var k = args[1];
            return 1 - jStat2.tukey.cdf(qscore, k, n - k);
          },
          tukeyhsd: function tukeyhsd(arrays) {
            var sd = jStat2.pooledstdev(arrays);
            var means = arrays.map(function(arr) {
              return jStat2.mean(arr);
            });
            var n = arrays.reduce(function(n2, arr) {
              return n2 + arr.length;
            }, 0);
            var results = [];
            for (var i2 = 0; i2 < arrays.length; ++i2) {
              for (var j = i2 + 1; j < arrays.length; ++j) {
                var p = jStat2.qtest(means[i2], means[j], arrays[i2].length, arrays[j].length, sd, n, arrays.length);
                results.push([[i2, j], p]);
              }
            }
            return results;
          }
        });
        jStat2.extend({
          // 2 different parameter setups
          // (value, alpha, sd, n)
          // (value, alpha, array)
          normalci: function normalci() {
            var args = slice.call(arguments), ans = new Array(2), change;
            if (args.length === 4) {
              change = Math2.abs(jStat2.normal.inv(args[1] / 2, 0, 1) * args[2] / Math2.sqrt(args[3]));
            } else {
              change = Math2.abs(jStat2.normal.inv(args[1] / 2, 0, 1) * jStat2.stdev(args[2]) / Math2.sqrt(args[2].length));
            }
            ans[0] = args[0] - change;
            ans[1] = args[0] + change;
            return ans;
          },
          // 2 different parameter setups
          // (value, alpha, sd, n)
          // (value, alpha, array)
          tci: function tci() {
            var args = slice.call(arguments), ans = new Array(2), change;
            if (args.length === 4) {
              change = Math2.abs(jStat2.studentt.inv(args[1] / 2, args[3] - 1) * args[2] / Math2.sqrt(args[3]));
            } else {
              change = Math2.abs(jStat2.studentt.inv(args[1] / 2, args[2].length - 1) * jStat2.stdev(args[2], true) / Math2.sqrt(args[2].length));
            }
            ans[0] = args[0] - change;
            ans[1] = args[0] + change;
            return ans;
          },
          significant: function significant(pvalue, alpha) {
            return pvalue < alpha;
          }
        });
        jStat2.extend(jStat2.fn, {
          normalci: function normalci(value, alpha) {
            return jStat2.normalci(value, alpha, this.toArray());
          },
          tci: function tci(value, alpha) {
            return jStat2.tci(value, alpha, this.toArray());
          }
        });
        function differenceOfProportions(p1, n1, p2, n2) {
          if (p1 > 1 || p2 > 1 || p1 <= 0 || p2 <= 0) {
            throw new Error("Proportions should be greater than 0 and less than 1");
          }
          var pooled = (p1 * n1 + p2 * n2) / (n1 + n2);
          var se = Math2.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
          return (p1 - p2) / se;
        }
        jStat2.extend(jStat2.fn, {
          oneSidedDifferenceOfProportions: function oneSidedDifferenceOfProportions(p1, n1, p2, n2) {
            var z = differenceOfProportions(p1, n1, p2, n2);
            return jStat2.ztest(z, 1);
          },
          twoSidedDifferenceOfProportions: function twoSidedDifferenceOfProportions(p1, n1, p2, n2) {
            var z = differenceOfProportions(p1, n1, p2, n2);
            return jStat2.ztest(z, 2);
          }
        });
      })(jStat, Math);
      jStat.models = /* @__PURE__ */ (function() {
        function sub_regress(exog) {
          var var_count = exog[0].length;
          var modelList = jStat.arange(var_count).map(function(endog_index) {
            var exog_index = jStat.arange(var_count).filter(function(i2) {
              return i2 !== endog_index;
            });
            return ols(
              jStat.col(exog, endog_index).map(function(x2) {
                return x2[0];
              }),
              jStat.col(exog, exog_index)
            );
          });
          return modelList;
        }
        function ols(endog, exog) {
          var nobs = endog.length;
          var df_model = exog[0].length - 1;
          var df_resid = nobs - df_model - 1;
          var coef = jStat.lstsq(exog, endog);
          var predict = jStat.multiply(exog, coef.map(function(x2) {
            return [x2];
          })).map(function(p) {
            return p[0];
          });
          var resid = jStat.subtract(endog, predict);
          var ybar = jStat.mean(endog);
          var SSE = jStat.sum(predict.map(function(f) {
            return Math.pow(f - ybar, 2);
          }));
          var SSR = jStat.sum(endog.map(function(y, i2) {
            return Math.pow(y - predict[i2], 2);
          }));
          var SST = SSE + SSR;
          var R2 = SSE / SST;
          return {
            exog,
            endog,
            nobs,
            df_model,
            df_resid,
            coef,
            predict,
            resid,
            ybar,
            SST,
            SSE,
            SSR,
            R2
          };
        }
        function t_test(model) {
          var subModelList = sub_regress(model.exog);
          var sigmaHat = Math.sqrt(model.SSR / model.df_resid);
          var seBetaHat = subModelList.map(function(mod) {
            var SST = mod.SST;
            var R2 = mod.R2;
            return sigmaHat / Math.sqrt(SST * (1 - R2));
          });
          var tStatistic = model.coef.map(function(coef, i2) {
            return (coef - 0) / seBetaHat[i2];
          });
          var pValue = tStatistic.map(function(t) {
            var leftppf = jStat.studentt.cdf(t, model.df_resid);
            return (leftppf > 0.5 ? 1 - leftppf : leftppf) * 2;
          });
          var c = jStat.studentt.inv(0.975, model.df_resid);
          var interval95 = model.coef.map(function(coef, i2) {
            var d = c * seBetaHat[i2];
            return [coef - d, coef + d];
          });
          return {
            se: seBetaHat,
            t: tStatistic,
            p: pValue,
            sigmaHat,
            interval95
          };
        }
        function F_test(model) {
          var F_statistic = model.R2 / model.df_model / ((1 - model.R2) / model.df_resid);
          var fcdf = function(x2, n1, n2) {
            return jStat.beta.cdf(x2 / (n2 / n1 + x2), n1 / 2, n2 / 2);
          };
          var pvalue = 1 - fcdf(F_statistic, model.df_model, model.df_resid);
          return { F_statistic, pvalue };
        }
        function ols_wrap(endog, exog) {
          var model = ols(endog, exog);
          var ttest = t_test(model);
          var ftest = F_test(model);
          var adjust_R2 = 1 - (1 - model.R2) * ((model.nobs - 1) / model.df_resid);
          model.t = ttest;
          model.f = ftest;
          model.adjust_R2 = adjust_R2;
          return model;
        }
        return { ols: ols_wrap };
      })();
      jStat.extend({
        buildxmatrix: function buildxmatrix() {
          var matrixRows = new Array(arguments.length);
          for (var i2 = 0; i2 < arguments.length; i2++) {
            var array2 = [1];
            matrixRows[i2] = array2.concat(arguments[i2]);
          }
          return jStat(matrixRows);
        },
        builddxmatrix: function builddxmatrix() {
          var matrixRows = new Array(arguments[0].length);
          for (var i2 = 0; i2 < arguments[0].length; i2++) {
            var array2 = [1];
            matrixRows[i2] = array2.concat(arguments[0][i2]);
          }
          return jStat(matrixRows);
        },
        buildjxmatrix: function buildjxmatrix(jMat) {
          var pass = new Array(jMat.length);
          for (var i2 = 0; i2 < jMat.length; i2++) {
            pass[i2] = jMat[i2];
          }
          return jStat.builddxmatrix(pass);
        },
        buildymatrix: function buildymatrix(array2) {
          return jStat(array2).transpose();
        },
        buildjymatrix: function buildjymatrix(jMat) {
          return jMat.transpose();
        },
        matrixmult: function matrixmult(A, B) {
          var i2, j, k, result, sum;
          if (A.cols() == B.rows()) {
            if (B.rows() > 1) {
              result = [];
              for (i2 = 0; i2 < A.rows(); i2++) {
                result[i2] = [];
                for (j = 0; j < B.cols(); j++) {
                  sum = 0;
                  for (k = 0; k < A.cols(); k++) {
                    sum += A.toArray()[i2][k] * B.toArray()[k][j];
                  }
                  result[i2][j] = sum;
                }
              }
              return jStat(result);
            }
            result = [];
            for (i2 = 0; i2 < A.rows(); i2++) {
              result[i2] = [];
              for (j = 0; j < B.cols(); j++) {
                sum = 0;
                for (k = 0; k < A.cols(); k++) {
                  sum += A.toArray()[i2][k] * B.toArray()[j];
                }
                result[i2][j] = sum;
              }
            }
            return jStat(result);
          }
        },
        //regress and regresst to be fixed
        regress: function regress(jMatX, jMatY) {
          var innerinv = jStat.xtranspxinv(jMatX);
          var xtransp = jMatX.transpose();
          var next = jStat.matrixmult(jStat(innerinv), xtransp);
          return jStat.matrixmult(next, jMatY);
        },
        regresst: function regresst(jMatX, jMatY, sides2) {
          var beta = jStat.regress(jMatX, jMatY);
          var compile = {};
          compile.anova = {};
          var jMatYBar = jStat.jMatYBar(jMatX, beta);
          compile.yBar = jMatYBar;
          var yAverage = jMatY.mean();
          compile.anova.residuals = jStat.residuals(jMatY, jMatYBar);
          compile.anova.ssr = jStat.ssr(jMatYBar, yAverage);
          compile.anova.msr = compile.anova.ssr / (jMatX[0].length - 1);
          compile.anova.sse = jStat.sse(jMatY, jMatYBar);
          compile.anova.mse = compile.anova.sse / (jMatY.length - (jMatX[0].length - 1) - 1);
          compile.anova.sst = jStat.sst(jMatY, yAverage);
          compile.anova.mst = compile.anova.sst / (jMatY.length - 1);
          compile.anova.r2 = 1 - compile.anova.sse / compile.anova.sst;
          if (compile.anova.r2 < 0) compile.anova.r2 = 0;
          compile.anova.fratio = compile.anova.msr / compile.anova.mse;
          compile.anova.pvalue = jStat.anovaftest(
            compile.anova.fratio,
            jMatX[0].length - 1,
            jMatY.length - (jMatX[0].length - 1) - 1
          );
          compile.anova.rmse = Math.sqrt(compile.anova.mse);
          compile.anova.r2adj = 1 - compile.anova.mse / compile.anova.mst;
          if (compile.anova.r2adj < 0) compile.anova.r2adj = 0;
          compile.stats = new Array(jMatX[0].length);
          var covar = jStat.xtranspxinv(jMatX);
          var sds, ts, ps;
          for (var i2 = 0; i2 < beta.length; i2++) {
            sds = Math.sqrt(compile.anova.mse * Math.abs(covar[i2][i2]));
            ts = Math.abs(beta[i2] / sds);
            ps = jStat.ttest(ts, jMatY.length - jMatX[0].length - 1, sides2);
            compile.stats[i2] = [beta[i2], sds, ts, ps];
          }
          compile.regress = beta;
          return compile;
        },
        xtranspx: function xtranspx(jMatX) {
          return jStat.matrixmult(jMatX.transpose(), jMatX);
        },
        xtranspxinv: function xtranspxinv(jMatX) {
          var inner = jStat.matrixmult(jMatX.transpose(), jMatX);
          var innerinv = jStat.inv(inner);
          return innerinv;
        },
        jMatYBar: function jMatYBar(jMatX, beta) {
          var yBar = jStat.matrixmult(jMatX, beta);
          return new jStat(yBar);
        },
        residuals: function residuals(jMatY, jMatYBar) {
          return jStat.matrixsubtract(jMatY, jMatYBar);
        },
        ssr: function ssr(jMatYBar, yAverage) {
          var ssr2 = 0;
          for (var i2 = 0; i2 < jMatYBar.length; i2++) {
            ssr2 += Math.pow(jMatYBar[i2] - yAverage, 2);
          }
          return ssr2;
        },
        sse: function sse(jMatY, jMatYBar) {
          var sse2 = 0;
          for (var i2 = 0; i2 < jMatY.length; i2++) {
            sse2 += Math.pow(jMatY[i2] - jMatYBar[i2], 2);
          }
          return sse2;
        },
        sst: function sst(jMatY, yAverage) {
          var sst2 = 0;
          for (var i2 = 0; i2 < jMatY.length; i2++) {
            sst2 += Math.pow(jMatY[i2] - yAverage, 2);
          }
          return sst2;
        },
        matrixsubtract: function matrixsubtract(A, B) {
          var ans = new Array(A.length);
          for (var i2 = 0; i2 < A.length; i2++) {
            ans[i2] = new Array(A[i2].length);
            for (var j = 0; j < A[i2].length; j++) {
              ans[i2][j] = A[i2][j] - B[i2][j];
            }
          }
          return jStat(ans);
        }
      });
      jStat.jStat = jStat;
      return jStat;
    });
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/criteria-eval.js
var require_criteria_eval = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/utils/criteria-eval.js"(exports) {
    var defaultOperator = "=";
    var validSymbols = [">", ">=", "<", "<=", "=", "<>"];
    var TOKEN_TYPE_OPERATOR = "operator";
    var TOKEN_TYPE_LITERAL = "literal";
    var SUPPORTED_TOKENS = [TOKEN_TYPE_OPERATOR, TOKEN_TYPE_LITERAL];
    exports.TOKEN_TYPE_OPERATOR = TOKEN_TYPE_OPERATOR;
    exports.TOKEN_TYPE_LITERAL = TOKEN_TYPE_LITERAL;
    function createToken(value, type) {
      if (SUPPORTED_TOKENS.indexOf(type) === -1) {
        throw new Error("Unsupported token type: " + type);
      }
      return {
        value,
        type
      };
    }
    function castValueToCorrectType(value) {
      if (typeof value !== "string") {
        return value;
      }
      if (/^\d+(\.\d+)?$/.test(value)) {
        value = value.indexOf(".") === -1 ? parseInt(value, 10) : parseFloat(value);
      }
      return value;
    }
    function tokenizeExpression(expression) {
      var expressionLength = expression.length;
      var tokens = [];
      var cursorIndex = 0;
      var processedValue = "";
      var processedSymbol = "";
      while (cursorIndex < expressionLength) {
        var char = expression.charAt(cursorIndex);
        switch (char) {
          case ">":
          case "<":
          case "=":
            processedSymbol = processedSymbol + char;
            if (processedValue.length > 0) {
              tokens.push(processedValue);
              processedValue = "";
            }
            break;
          default:
            if (processedSymbol.length > 0) {
              tokens.push(processedSymbol);
              processedSymbol = "";
            }
            processedValue = processedValue + char;
            break;
        }
        cursorIndex++;
      }
      if (processedValue.length > 0) {
        tokens.push(processedValue);
      }
      if (processedSymbol.length > 0) {
        tokens.push(processedSymbol);
      }
      return tokens;
    }
    function analyzeTokens(tokens) {
      var literalValue = "";
      var analyzedTokens = [];
      for (var i2 = 0; i2 < tokens.length; i2++) {
        var token = tokens[i2];
        if (i2 === 0 && validSymbols.indexOf(token) >= 0) {
          analyzedTokens.push(createToken(token, TOKEN_TYPE_OPERATOR));
        } else {
          literalValue += token;
        }
      }
      if (literalValue.length > 0) {
        analyzedTokens.push(createToken(castValueToCorrectType(literalValue), TOKEN_TYPE_LITERAL));
      }
      if (analyzedTokens.length > 0 && analyzedTokens[0].type !== TOKEN_TYPE_OPERATOR) {
        analyzedTokens.unshift(createToken(defaultOperator, TOKEN_TYPE_OPERATOR));
      }
      return analyzedTokens;
    }
    function computeExpression(tokens) {
      var values = [];
      var operator;
      for (var i2 = 0; i2 < tokens.length; i2++) {
        var token = tokens[i2];
        switch (token.type) {
          case TOKEN_TYPE_OPERATOR:
            operator = token.value;
            break;
          case TOKEN_TYPE_LITERAL:
            values.push(token.value);
            break;
        }
      }
      return evaluate(values, operator);
    }
    function evaluate(values, operator) {
      var result = false;
      switch (operator) {
        case ">":
          result = values[0] > values[1];
          break;
        case ">=":
          result = values[0] >= values[1];
          break;
        case "<":
          result = values[0] < values[1];
          break;
        case "<=":
          result = values[0] <= values[1];
          break;
        case "=":
          result = values[0] == values[1];
          break;
        case "<>":
          result = values[0] != values[1];
          break;
      }
      return result;
    }
    exports.parse = function(expression) {
      return analyzeTokens(tokenizeExpression(expression));
    };
    exports.createToken = createToken;
    exports.compute = computeExpression;
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/miscellaneous.js
var require_miscellaneous = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/miscellaneous.js"(exports) {
    var utils = require_common();
    var error2 = require_error2();
    exports.UNIQUE = function() {
      var result = [];
      for (var i2 = 0; i2 < arguments.length; ++i2) {
        var hasElement = false;
        var element = arguments[i2];
        for (var j = 0; j < result.length; ++j) {
          hasElement = result[j] === element;
          if (hasElement) {
            break;
          }
        }
        if (!hasElement) {
          result.push(element);
        }
      }
      return result;
    };
    exports.FLATTEN = utils.flatten;
    exports.ARGS2ARRAY = function() {
      return Array.prototype.slice.call(arguments, 0);
    };
    exports.REFERENCE = function(context, reference) {
      if (!arguments.length) {
        return error2.error;
      }
      try {
        var path2 = reference.split(".");
        var result = context;
        for (var i2 = 0; i2 < path2.length; ++i2) {
          var step = path2[i2];
          if (step[step.length - 1] === "]") {
            var opening = step.indexOf("[");
            var index = step.substring(opening + 1, step.length - 1);
            result = result[step.substring(0, opening)][index];
          } else {
            result = result[step];
          }
        }
        return result;
      } catch (error3) {
      }
    };
    exports.JOIN = function(array2, separator) {
      return array2.join(separator);
    };
    exports.NUMBERS = function() {
      var possibleNumbers = utils.flatten(arguments);
      return possibleNumbers.filter(function(el) {
        return typeof el === "number";
      });
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/statistical.js
var require_statistical = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/statistical.js"(exports) {
    var mathTrig = require_math_trig();
    var text = require_text();
    var jStat = require_jstat();
    var utils = require_common();
    var evalExpression = require_criteria_eval();
    var error2 = require_error2();
    var misc = require_miscellaneous();
    var SQRT2PI = 2.5066282746310002;
    exports.AVEDEV = function() {
      var flatArguments = utils.flatten(arguments);
      var flatArgumentsDefined = flatArguments.filter(utils.isDefined);
      if (flatArgumentsDefined.length === 0) {
        return error2.num;
      }
      var range = utils.parseNumberArray(flatArgumentsDefined);
      if (range instanceof Error) {
        return range;
      }
      return jStat.sum(jStat(range).subtract(jStat.mean(range)).abs()[0]) / range.length;
    };
    exports.AVERAGE = function() {
      var flatArguments = utils.flatten(arguments);
      var flatArgumentsDefined = flatArguments.filter(utils.isDefined);
      if (flatArgumentsDefined.length === 0) {
        return error2.div0;
      }
      var someError = utils.anyError.apply(void 0, flatArgumentsDefined);
      if (someError) {
        return someError;
      }
      var range = utils.numbers(flatArgumentsDefined);
      var n = range.length;
      var sum = 0;
      var count = 0;
      var result;
      for (var i2 = 0; i2 < n; i2++) {
        sum += range[i2];
        count += 1;
      }
      result = sum / count;
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.AVERAGEA = function() {
      var flatArguments = utils.flatten(arguments);
      var flatArgumentsDefined = flatArguments.filter(utils.isDefined);
      if (flatArgumentsDefined.length === 0) {
        return error2.div0;
      }
      var someError = utils.anyError.apply(void 0, flatArgumentsDefined);
      if (someError) {
        return someError;
      }
      var range = flatArgumentsDefined;
      var n = range.length;
      var sum = 0;
      var count = 0;
      var result;
      for (var i2 = 0; i2 < n; i2++) {
        var el = range[i2];
        if (typeof el === "number") {
          sum += el;
        }
        if (el === true) {
          sum++;
        }
        if (el !== null) {
          count++;
        }
      }
      result = sum / count;
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.AVERAGEIF = function(range, criteria, average_range) {
      if (arguments.length <= 1) {
        return error2.na;
      }
      average_range = average_range || range;
      var flatAverageRange = utils.flatten(average_range);
      var flatAverageRangeDefined = flatAverageRange.filter(utils.isDefined);
      average_range = utils.parseNumberArray(flatAverageRangeDefined);
      range = utils.flatten(range);
      if (average_range instanceof Error) {
        return average_range;
      }
      var average_count = 0;
      var result = 0;
      var isWildcard = criteria === void 0 || criteria === "*";
      var tokenizedCriteria = isWildcard ? null : evalExpression.parse(criteria + "");
      for (var i2 = 0; i2 < range.length; i2++) {
        var value = range[i2];
        if (isWildcard) {
          result += average_range[i2];
          average_count++;
        } else {
          var tokens = [evalExpression.createToken(value, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
          if (evalExpression.compute(tokens)) {
            result += average_range[i2];
            average_count++;
          }
        }
      }
      return result / average_count;
    };
    exports.AVERAGEIFS = function() {
      var args = utils.argsToArray(arguments);
      var criteriaLength = (args.length - 1) / 2;
      var range = utils.flatten(args[0]);
      var count = 0;
      var result = 0;
      for (var i2 = 0; i2 < range.length; i2++) {
        var isMeetCondition = false;
        for (var j = 0; j < criteriaLength; j++) {
          var value = args[2 * j + 1][i2];
          var criteria = args[2 * j + 2];
          var isWildcard = criteria === void 0 || criteria === "*";
          var computedResult = false;
          if (isWildcard) {
            computedResult = true;
          } else {
            var tokenizedCriteria = evalExpression.parse(criteria + "");
            var tokens = [evalExpression.createToken(value, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
            computedResult = evalExpression.compute(tokens);
          }
          if (!computedResult) {
            isMeetCondition = false;
            break;
          }
          isMeetCondition = true;
        }
        if (isMeetCondition) {
          result += range[i2];
          count++;
        }
      }
      var average = result / count;
      if (isNaN(average)) {
        return 0;
      } else {
        return average;
      }
    };
    exports.BETA = {};
    exports.BETA.DIST = function(x2, alpha, beta, cumulative, A, B) {
      if (arguments.length < 4) {
        return error2.value;
      }
      A = A === void 0 ? 0 : A;
      B = B === void 0 ? 1 : B;
      x2 = utils.parseNumber(x2);
      alpha = utils.parseNumber(alpha);
      beta = utils.parseNumber(beta);
      A = utils.parseNumber(A);
      B = utils.parseNumber(B);
      if (utils.anyIsError(x2, alpha, beta, A, B)) {
        return error2.value;
      }
      x2 = (x2 - A) / (B - A);
      return cumulative ? jStat.beta.cdf(x2, alpha, beta) : jStat.beta.pdf(x2, alpha, beta);
    };
    exports.BETA.INV = function(probability, alpha, beta, A, B) {
      A = A === void 0 ? 0 : A;
      B = B === void 0 ? 1 : B;
      probability = utils.parseNumber(probability);
      alpha = utils.parseNumber(alpha);
      beta = utils.parseNumber(beta);
      A = utils.parseNumber(A);
      B = utils.parseNumber(B);
      if (utils.anyIsError(probability, alpha, beta, A, B)) {
        return error2.value;
      }
      return jStat.beta.inv(probability, alpha, beta) * (B - A) + A;
    };
    exports.BINOM = {};
    exports.BINOM.DIST = function(successes, trials, probability, cumulative) {
      successes = utils.parseNumber(successes);
      trials = utils.parseNumber(trials);
      probability = utils.parseNumber(probability);
      cumulative = utils.parseNumber(cumulative);
      if (utils.anyIsError(successes, trials, probability, cumulative)) {
        return error2.value;
      }
      return cumulative ? jStat.binomial.cdf(successes, trials, probability) : jStat.binomial.pdf(successes, trials, probability);
    };
    exports.BINOM.DIST.RANGE = function(trials, probability, successes, successes2) {
      successes2 = successes2 === void 0 ? successes : successes2;
      trials = utils.parseNumber(trials);
      probability = utils.parseNumber(probability);
      successes = utils.parseNumber(successes);
      successes2 = utils.parseNumber(successes2);
      if (utils.anyIsError(trials, probability, successes, successes2)) {
        return error2.value;
      }
      var result = 0;
      for (var i2 = successes; i2 <= successes2; i2++) {
        result += mathTrig.COMBIN(trials, i2) * Math.pow(probability, i2) * Math.pow(1 - probability, trials - i2);
      }
      return result;
    };
    exports.BINOM.INV = function(trials, probability, alpha) {
      trials = utils.parseNumber(trials);
      probability = utils.parseNumber(probability);
      alpha = utils.parseNumber(alpha);
      if (utils.anyIsError(trials, probability, alpha)) {
        return error2.value;
      }
      var x2 = 0;
      while (x2 <= trials) {
        if (jStat.binomial.cdf(x2, trials, probability) >= alpha) {
          return x2;
        }
        x2++;
      }
    };
    exports.CHISQ = {};
    exports.CHISQ.DIST = function(x2, k, cumulative) {
      x2 = utils.parseNumber(x2);
      k = utils.parseNumber(k);
      if (utils.anyIsError(x2, k)) {
        return error2.value;
      }
      return cumulative ? jStat.chisquare.cdf(x2, k) : jStat.chisquare.pdf(x2, k);
    };
    exports.CHISQ.DIST.RT = function(x2, k) {
      if (!x2 | !k) {
        return error2.na;
      }
      if (x2 < 1 || k > Math.pow(10, 10)) {
        return error2.num;
      }
      if (typeof x2 !== "number" || typeof k !== "number") {
        return error2.value;
      }
      return 1 - jStat.chisquare.cdf(x2, k);
    };
    exports.CHISQ.INV = function(probability, k) {
      probability = utils.parseNumber(probability);
      k = utils.parseNumber(k);
      if (utils.anyIsError(probability, k)) {
        return error2.value;
      }
      return jStat.chisquare.inv(probability, k);
    };
    exports.CHISQ.INV.RT = function(p, k) {
      if (!p | !k) {
        return error2.na;
      }
      if (p < 0 || p > 1 || k < 1 || k > Math.pow(10, 10)) {
        return error2.num;
      }
      if (typeof p !== "number" || typeof k !== "number") {
        return error2.value;
      }
      return jStat.chisquare.inv(1 - p, k);
    };
    exports.CHISQ.TEST = function(observed, expected) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (!(observed instanceof Array) || !(expected instanceof Array)) {
        return error2.value;
      }
      if (observed.length !== expected.length) {
        return error2.value;
      }
      if (observed[0] && expected[0] && observed[0].length !== expected[0].length) {
        return error2.value;
      }
      var row = observed.length;
      var tmp, i2, j;
      for (i2 = 0; i2 < row; i2++) {
        if (!(observed[i2] instanceof Array)) {
          tmp = observed[i2];
          observed[i2] = [];
          observed[i2].push(tmp);
        }
        if (!(expected[i2] instanceof Array)) {
          tmp = expected[i2];
          expected[i2] = [];
          expected[i2].push(tmp);
        }
      }
      var col = observed[0].length;
      var dof = col === 1 ? row - 1 : (row - 1) * (col - 1);
      var xsqr = 0;
      var Pi = Math.PI;
      for (i2 = 0; i2 < row; i2++) {
        for (j = 0; j < col; j++) {
          xsqr += Math.pow(observed[i2][j] - expected[i2][j], 2) / expected[i2][j];
        }
      }
      function ChiSq(xsqr2, dof2) {
        var p = Math.exp(-0.5 * xsqr2);
        if (dof2 % 2 === 1) {
          p = p * Math.sqrt(2 * xsqr2 / Pi);
        }
        var k = dof2;
        while (k >= 2) {
          p = p * xsqr2 / k;
          k = k - 2;
        }
        var t = p;
        var a = dof2;
        while (t > 1e-10 * p) {
          a = a + 2;
          t = t * xsqr2 / a;
          p = p + t;
        }
        return 1 - p;
      }
      return Math.round(ChiSq(xsqr, dof) * 1e6) / 1e6;
    };
    exports.COLUMN = function(matrix, index) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (index < 0) {
        return error2.num;
      }
      if (!(matrix instanceof Array) || typeof index !== "number") {
        return error2.value;
      }
      if (matrix.length === 0) {
        return void 0;
      }
      return jStat.col(matrix, index);
    };
    exports.COLUMNS = function(matrix) {
      if (arguments.length !== 1) {
        return error2.na;
      }
      if (!(matrix instanceof Array)) {
        return error2.value;
      }
      if (matrix.length === 0) {
        return 0;
      }
      return jStat.cols(matrix);
    };
    exports.CONFIDENCE = {};
    exports.CONFIDENCE.NORM = function(alpha, sd, n) {
      alpha = utils.parseNumber(alpha);
      sd = utils.parseNumber(sd);
      n = utils.parseNumber(n);
      if (utils.anyIsError(alpha, sd, n)) {
        return error2.value;
      }
      return jStat.normalci(1, alpha, sd, n)[1] - 1;
    };
    exports.CONFIDENCE.T = function(alpha, sd, n) {
      alpha = utils.parseNumber(alpha);
      sd = utils.parseNumber(sd);
      n = utils.parseNumber(n);
      if (utils.anyIsError(alpha, sd, n)) {
        return error2.value;
      }
      return jStat.tci(1, alpha, sd, n)[1] - 1;
    };
    exports.CORREL = function(array1, array2) {
      array1 = utils.parseNumberArray(utils.flatten(array1));
      array2 = utils.parseNumberArray(utils.flatten(array2));
      if (utils.anyIsError(array1, array2)) {
        return error2.value;
      }
      return jStat.corrcoeff(array1, array2);
    };
    exports.COUNT = function() {
      var flatArguments = utils.flatten(arguments);
      return utils.numbers(flatArguments).length;
    };
    exports.COUNTA = function() {
      var flatArguments = utils.flatten(arguments);
      return flatArguments.length - exports.COUNTBLANK(flatArguments);
    };
    exports.COUNTIN = function(range, value) {
      var result = 0;
      range = utils.flatten(range);
      for (var i2 = 0; i2 < range.length; i2++) {
        if (range[i2] === value) {
          result++;
        }
      }
      return result;
    };
    exports.COUNTBLANK = function() {
      var range = utils.flatten(arguments);
      var blanks = 0;
      var element;
      for (var i2 = 0; i2 < range.length; i2++) {
        element = range[i2];
        if (element === void 0 || element === null || element === "") {
          blanks++;
        }
      }
      return blanks;
    };
    exports.COUNTIF = function(range, criteria) {
      range = utils.flatten(range);
      var isWildcard = criteria === void 0 || criteria === "*";
      if (isWildcard) {
        return range.length;
      }
      var matches = 0;
      var tokenizedCriteria = evalExpression.parse(criteria + "");
      for (var i2 = 0; i2 < range.length; i2++) {
        var value = range[i2];
        var tokens = [evalExpression.createToken(value, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
        if (evalExpression.compute(tokens)) {
          matches++;
        }
      }
      return matches;
    };
    exports.COUNTIFS = function() {
      var args = utils.argsToArray(arguments);
      var results = new Array(utils.flatten(args[0]).length);
      for (var i2 = 0; i2 < results.length; i2++) {
        results[i2] = true;
      }
      for (i2 = 0; i2 < args.length; i2 += 2) {
        var range = utils.flatten(args[i2]);
        var criteria = args[i2 + 1];
        var isWildcard = criteria === void 0 || criteria === "*";
        if (!isWildcard) {
          var tokenizedCriteria = evalExpression.parse(criteria + "");
          for (var j = 0; j < range.length; j++) {
            var value = range[j];
            var tokens = [evalExpression.createToken(value, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
            results[j] = results[j] && evalExpression.compute(tokens);
          }
        }
      }
      var result = 0;
      for (i2 = 0; i2 < results.length; i2++) {
        if (results[i2]) {
          result++;
        }
      }
      return result;
    };
    exports.COUNTUNIQUE = function() {
      return misc.UNIQUE.apply(null, utils.flatten(arguments)).length;
    };
    exports.COVARIANCE = {};
    exports.COVARIANCE.P = function(array1, array2) {
      array1 = utils.parseNumberArray(utils.flatten(array1));
      array2 = utils.parseNumberArray(utils.flatten(array2));
      if (utils.anyIsError(array1, array2)) {
        return error2.value;
      }
      var mean1 = jStat.mean(array1);
      var mean2 = jStat.mean(array2);
      var result = 0;
      var n = array1.length;
      for (var i2 = 0; i2 < n; i2++) {
        result += (array1[i2] - mean1) * (array2[i2] - mean2);
      }
      return result / n;
    };
    exports.COVARIANCE.S = function(array1, array2) {
      array1 = utils.parseNumberArray(utils.flatten(array1));
      array2 = utils.parseNumberArray(utils.flatten(array2));
      if (utils.anyIsError(array1, array2)) {
        return error2.value;
      }
      return jStat.covariance(array1, array2);
    };
    exports.DEVSQ = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var mean = jStat.mean(range);
      var result = 0;
      for (var i2 = 0; i2 < range.length; i2++) {
        result += Math.pow(range[i2] - mean, 2);
      }
      return result;
    };
    exports.EXPON = {};
    exports.EXPON.DIST = function(x2, lambda, cumulative) {
      x2 = utils.parseNumber(x2);
      lambda = utils.parseNumber(lambda);
      if (utils.anyIsError(x2, lambda)) {
        return error2.value;
      }
      return cumulative ? jStat.exponential.cdf(x2, lambda) : jStat.exponential.pdf(x2, lambda);
    };
    exports.F = {};
    exports.F.DIST = function(x2, d1, d2, cumulative) {
      x2 = utils.parseNumber(x2);
      d1 = utils.parseNumber(d1);
      d2 = utils.parseNumber(d2);
      if (utils.anyIsError(x2, d1, d2)) {
        return error2.value;
      }
      return cumulative ? jStat.centralF.cdf(x2, d1, d2) : jStat.centralF.pdf(x2, d1, d2);
    };
    exports.F.DIST.RT = function(x2, d1, d2) {
      if (arguments.length !== 3) {
        return error2.na;
      }
      if (x2 < 0 || d1 < 1 || d2 < 1) {
        return error2.num;
      }
      if (typeof x2 !== "number" || typeof d1 !== "number" || typeof d2 !== "number") {
        return error2.value;
      }
      return 1 - jStat.centralF.cdf(x2, d1, d2);
    };
    exports.F.INV = function(probability, d1, d2) {
      probability = utils.parseNumber(probability);
      d1 = utils.parseNumber(d1);
      d2 = utils.parseNumber(d2);
      if (utils.anyIsError(probability, d1, d2)) {
        return error2.value;
      }
      if (probability <= 0 || probability > 1) {
        return error2.num;
      }
      return jStat.centralF.inv(probability, d1, d2);
    };
    exports.F.INV.RT = function(p, d1, d2) {
      if (arguments.length !== 3) {
        return error2.na;
      }
      if (p < 0 || p > 1 || d1 < 1 || d1 > Math.pow(10, 10) || d2 < 1 || d2 > Math.pow(10, 10)) {
        return error2.num;
      }
      if (typeof p !== "number" || typeof d1 !== "number" || typeof d2 !== "number") {
        return error2.value;
      }
      return jStat.centralF.inv(1 - p, d1, d2);
    };
    exports.F.TEST = function(array1, array2) {
      if (!array1 || !array2) {
        return error2.na;
      }
      if (!(array1 instanceof Array) || !(array2 instanceof Array)) {
        return error2.na;
      }
      if (array1.length < 2 || array2.length < 2) {
        return error2.div0;
      }
      var sumOfSquares = function(values, x12) {
        var sum = 0;
        for (var i2 = 0; i2 < values.length; i2++) {
          sum += Math.pow(values[i2] - x12, 2);
        }
        return sum;
      };
      var x1 = mathTrig.SUM(array1) / array1.length;
      var x2 = mathTrig.SUM(array2) / array2.length;
      var sum1 = sumOfSquares(array1, x1) / (array1.length - 1);
      var sum2 = sumOfSquares(array2, x2) / (array2.length - 1);
      return sum1 / sum2;
    };
    exports.FISHER = function(x2) {
      x2 = utils.parseNumber(x2);
      if (x2 instanceof Error) {
        return x2;
      }
      return Math.log((1 + x2) / (1 - x2)) / 2;
    };
    exports.FISHERINV = function(y) {
      y = utils.parseNumber(y);
      if (y instanceof Error) {
        return y;
      }
      var e2y = Math.exp(2 * y);
      return (e2y - 1) / (e2y + 1);
    };
    exports.FORECAST = function(x2, data_y, data_x) {
      x2 = utils.parseNumber(x2);
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(x2, data_y, data_x)) {
        return error2.value;
      }
      var xmean = jStat.mean(data_x);
      var ymean = jStat.mean(data_y);
      var n = data_x.length;
      var num = 0;
      var den = 0;
      for (var i2 = 0; i2 < n; i2++) {
        num += (data_x[i2] - xmean) * (data_y[i2] - ymean);
        den += Math.pow(data_x[i2] - xmean, 2);
      }
      var b = num / den;
      var a = ymean - b * xmean;
      return a + b * x2;
    };
    exports.FREQUENCY = function(data, bins) {
      data = utils.parseNumberArray(utils.flatten(data));
      bins = utils.parseNumberArray(utils.flatten(bins));
      if (utils.anyIsError(data, bins)) {
        return error2.value;
      }
      var n = data.length;
      var b = bins.length;
      var r = [];
      for (var i2 = 0; i2 <= b; i2++) {
        r[i2] = 0;
        for (var j = 0; j < n; j++) {
          if (i2 === 0) {
            if (data[j] <= bins[0]) {
              r[0] += 1;
            }
          } else if (i2 < b) {
            if (data[j] > bins[i2 - 1] && data[j] <= bins[i2]) {
              r[i2] += 1;
            }
          } else if (i2 === b) {
            if (data[j] > bins[b - 1]) {
              r[b] += 1;
            }
          }
        }
      }
      return r;
    };
    exports.GAMMA = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.num;
      }
      if (parseInt(number3, 10) === number3 && number3 < 0) {
        return error2.num;
      }
      return jStat.gammafn(number3);
    };
    exports.GAMMA.DIST = function(value, alpha, beta, cumulative) {
      if (arguments.length !== 4) {
        return error2.na;
      }
      if (value < 0 || alpha <= 0 || beta <= 0) {
        return error2.value;
      }
      if (typeof value !== "number" || typeof alpha !== "number" || typeof beta !== "number") {
        return error2.value;
      }
      return cumulative ? jStat.gamma.cdf(value, alpha, beta, true) : jStat.gamma.pdf(value, alpha, beta, false);
    };
    exports.GAMMA.INV = function(probability, alpha, beta) {
      if (arguments.length !== 3) {
        return error2.na;
      }
      if (probability < 0 || probability > 1 || alpha <= 0 || beta <= 0) {
        return error2.num;
      }
      if (typeof probability !== "number" || typeof alpha !== "number" || typeof beta !== "number") {
        return error2.value;
      }
      return jStat.gamma.inv(probability, alpha, beta);
    };
    exports.GAMMALN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return jStat.gammaln(number3);
    };
    exports.GAMMALN.PRECISE = function(x2) {
      if (arguments.length !== 1) {
        return error2.na;
      }
      if (x2 <= 0) {
        return error2.num;
      }
      if (typeof x2 !== "number") {
        return error2.value;
      }
      return jStat.gammaln(x2);
    };
    exports.GAUSS = function(z) {
      z = utils.parseNumber(z);
      if (z instanceof Error) {
        return z;
      }
      return jStat.normal.cdf(z, 0, 1) - 0.5;
    };
    exports.GEOMEAN = function() {
      var args = utils.parseNumberArray(utils.flatten(arguments));
      if (args instanceof Error) {
        return args;
      }
      return jStat.geomean(args);
    };
    exports.GROWTH = function(known_y, known_x, new_x, use_const) {
      known_y = utils.parseNumberArray(known_y);
      if (known_y instanceof Error) {
        return known_y;
      }
      var i2;
      if (known_x === void 0) {
        known_x = [];
        for (i2 = 1; i2 <= known_y.length; i2++) {
          known_x.push(i2);
        }
      }
      if (new_x === void 0) {
        new_x = [];
        for (i2 = 1; i2 <= known_y.length; i2++) {
          new_x.push(i2);
        }
      }
      known_x = utils.parseNumberArray(known_x);
      new_x = utils.parseNumberArray(new_x);
      if (utils.anyIsError(known_x, new_x)) {
        return error2.value;
      }
      if (use_const === void 0) {
        use_const = true;
      }
      var n = known_y.length;
      var avg_x = 0;
      var avg_y = 0;
      var avg_xy = 0;
      var avg_xx = 0;
      for (i2 = 0; i2 < n; i2++) {
        var x2 = known_x[i2];
        var y = Math.log(known_y[i2]);
        avg_x += x2;
        avg_y += y;
        avg_xy += x2 * y;
        avg_xx += x2 * x2;
      }
      avg_x /= n;
      avg_y /= n;
      avg_xy /= n;
      avg_xx /= n;
      var beta;
      var alpha;
      if (use_const) {
        beta = (avg_xy - avg_x * avg_y) / (avg_xx - avg_x * avg_x);
        alpha = avg_y - beta * avg_x;
      } else {
        beta = avg_xy / avg_xx;
        alpha = 0;
      }
      var new_y = [];
      for (i2 = 0; i2 < new_x.length; i2++) {
        new_y.push(Math.exp(alpha + beta * new_x[i2]));
      }
      return new_y;
    };
    exports.HARMEAN = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var n = range.length;
      var den = 0;
      for (var i2 = 0; i2 < n; i2++) {
        den += 1 / range[i2];
      }
      return n / den;
    };
    exports.HYPGEOM = {};
    exports.HYPGEOM.DIST = function(x2, n, M, N, cumulative) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      M = utils.parseNumber(M);
      N = utils.parseNumber(N);
      if (utils.anyIsError(x2, n, M, N)) {
        return error2.value;
      }
      function pdf(x3, n2, M2, N2) {
        return mathTrig.COMBIN(M2, x3) * mathTrig.COMBIN(N2 - M2, n2 - x3) / mathTrig.COMBIN(N2, n2);
      }
      function cdf(x3, n2, M2, N2) {
        var result = 0;
        for (var i2 = 0; i2 <= x3; i2++) {
          result += pdf(i2, n2, M2, N2);
        }
        return result;
      }
      return cumulative ? cdf(x2, n, M, N) : pdf(x2, n, M, N);
    };
    exports.INTERCEPT = function(known_y, known_x) {
      known_y = utils.parseNumberArray(known_y);
      known_x = utils.parseNumberArray(known_x);
      if (utils.anyIsError(known_y, known_x)) {
        return error2.value;
      }
      if (known_y.length !== known_x.length) {
        return error2.na;
      }
      return exports.FORECAST(0, known_y, known_x);
    };
    exports.KURT = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var mean = jStat.mean(range);
      var n = range.length;
      var sigma = 0;
      for (var i2 = 0; i2 < n; i2++) {
        sigma += Math.pow(range[i2] - mean, 4);
      }
      sigma = sigma / Math.pow(jStat.stdev(range, true), 4);
      return n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * sigma - 3 * (n - 1) * (n - 1) / ((n - 2) * (n - 3));
    };
    exports.LARGE = function(range, k) {
      range = utils.parseNumberArray(utils.flatten(range));
      k = utils.parseNumber(k);
      if (utils.anyIsError(range, k)) {
        return range;
      }
      if (k < 0 || range.length < k) {
        return error2.value;
      }
      return range.sort(function(a, b) {
        return b - a;
      })[k - 1];
    };
    exports.LINEST = function(data_y, data_x) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(data_y, data_x)) {
        return error2.value;
      }
      var ymean = jStat.mean(data_y);
      var xmean = jStat.mean(data_x);
      var n = data_x.length;
      var num = 0;
      var den = 0;
      for (var i2 = 0; i2 < n; i2++) {
        num += (data_x[i2] - xmean) * (data_y[i2] - ymean);
        den += Math.pow(data_x[i2] - xmean, 2);
      }
      var m = num / den;
      var b = ymean - m * xmean;
      return [m, b];
    };
    exports.LOGEST = function(data_y, data_x) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(data_y, data_x)) {
        return error2.value;
      }
      for (var i2 = 0; i2 < data_y.length; i2++) {
        data_y[i2] = Math.log(data_y[i2]);
      }
      var result = exports.LINEST(data_y, data_x);
      result[0] = Math.round(Math.exp(result[0]) * 1e6) / 1e6;
      result[1] = Math.round(Math.exp(result[1]) * 1e6) / 1e6;
      return result;
    };
    exports.LOGNORM = {};
    exports.LOGNORM.DIST = function(x2, mean, sd, cumulative) {
      x2 = utils.parseNumber(x2);
      mean = utils.parseNumber(mean);
      sd = utils.parseNumber(sd);
      if (utils.anyIsError(x2, mean, sd)) {
        return error2.value;
      }
      return cumulative ? jStat.lognormal.cdf(x2, mean, sd) : jStat.lognormal.pdf(x2, mean, sd);
    };
    exports.LOGNORM.INV = function(probability, mean, sd) {
      probability = utils.parseNumber(probability);
      mean = utils.parseNumber(mean);
      sd = utils.parseNumber(sd);
      if (utils.anyIsError(probability, mean, sd)) {
        return error2.value;
      }
      return jStat.lognormal.inv(probability, mean, sd);
    };
    exports.MAX = function() {
      var flatArguments = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, flatArguments);
      if (someError) {
        return someError;
      }
      var range = utils.numbers(flatArguments);
      return range.length === 0 ? 0 : Math.max.apply(Math, range);
    };
    exports.MAXA = function() {
      var flatArguments = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, flatArguments);
      if (someError) {
        return someError;
      }
      var range = utils.arrayValuesToNumbers(flatArguments);
      range = range.map(function(value) {
        return value === void 0 || value === null ? 0 : value;
      });
      return range.length === 0 ? 0 : Math.max.apply(Math, range);
    };
    exports.MEDIAN = function() {
      var flatArguments = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, flatArguments);
      if (someError) {
        return someError;
      }
      var range = utils.arrayValuesToNumbers(flatArguments);
      var result = jStat.median(range);
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.MIN = function() {
      var flatArguments = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, flatArguments);
      if (someError) {
        return someError;
      }
      var range = utils.numbers(flatArguments);
      return range.length === 0 ? 0 : Math.min.apply(Math, range);
    };
    exports.MINA = function() {
      var flatArguments = utils.flatten(arguments);
      var someError = utils.anyError.apply(void 0, flatArguments);
      if (someError) {
        return someError;
      }
      var range = utils.arrayValuesToNumbers(flatArguments);
      range = range.map(function(value) {
        return value === void 0 || value === null ? 0 : value;
      });
      return range.length === 0 ? 0 : Math.min.apply(Math, range);
    };
    exports.MODE = {};
    exports.MODE.MULT = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var n = range.length;
      var count = {};
      var maxItems = [];
      var max = 0;
      var currentItem;
      for (var i2 = 0; i2 < n; i2++) {
        currentItem = range[i2];
        count[currentItem] = count[currentItem] ? count[currentItem] + 1 : 1;
        if (count[currentItem] > max) {
          max = count[currentItem];
          maxItems = [];
        }
        if (count[currentItem] === max) {
          maxItems[maxItems.length] = currentItem;
        }
      }
      return maxItems;
    };
    exports.MODE.SNGL = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      return exports.MODE.MULT(range).sort(function(a, b) {
        return a - b;
      })[0];
    };
    exports.NEGBINOM = {};
    exports.NEGBINOM.DIST = function(k, r, p, cumulative) {
      k = utils.parseNumber(k);
      r = utils.parseNumber(r);
      p = utils.parseNumber(p);
      if (utils.anyIsError(k, r, p)) {
        return error2.value;
      }
      return cumulative ? jStat.negbin.cdf(k, r, p) : jStat.negbin.pdf(k, r, p);
    };
    exports.NORM = {};
    exports.NORM.DIST = function(x2, mean, sd, cumulative) {
      x2 = utils.parseNumber(x2);
      mean = utils.parseNumber(mean);
      sd = utils.parseNumber(sd);
      if (utils.anyIsError(x2, mean, sd)) {
        return error2.value;
      }
      if (sd <= 0) {
        return error2.num;
      }
      return cumulative ? jStat.normal.cdf(x2, mean, sd) : jStat.normal.pdf(x2, mean, sd);
    };
    exports.NORM.INV = function(probability, mean, sd) {
      probability = utils.parseNumber(probability);
      mean = utils.parseNumber(mean);
      sd = utils.parseNumber(sd);
      if (utils.anyIsError(probability, mean, sd)) {
        return error2.value;
      }
      return jStat.normal.inv(probability, mean, sd);
    };
    exports.NORM.S = {};
    exports.NORM.S.DIST = function(z, cumulative) {
      z = utils.parseNumber(z);
      if (z instanceof Error) {
        return error2.value;
      }
      return cumulative ? jStat.normal.cdf(z, 0, 1) : jStat.normal.pdf(z, 0, 1);
    };
    exports.NORM.S.INV = function(probability) {
      probability = utils.parseNumber(probability);
      if (probability instanceof Error) {
        return error2.value;
      }
      return jStat.normal.inv(probability, 0, 1);
    };
    exports.PEARSON = function(data_x, data_y) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(data_y, data_x)) {
        return error2.value;
      }
      var xmean = jStat.mean(data_x);
      var ymean = jStat.mean(data_y);
      var n = data_x.length;
      var num = 0;
      var den1 = 0;
      var den2 = 0;
      for (var i2 = 0; i2 < n; i2++) {
        num += (data_x[i2] - xmean) * (data_y[i2] - ymean);
        den1 += Math.pow(data_x[i2] - xmean, 2);
        den2 += Math.pow(data_y[i2] - ymean, 2);
      }
      return num / Math.sqrt(den1 * den2);
    };
    exports.PERCENTILE = {};
    exports.PERCENTILE.EXC = function(array2, k) {
      array2 = utils.parseNumberArray(utils.flatten(array2));
      k = utils.parseNumber(k);
      if (utils.anyIsError(array2, k)) {
        return error2.value;
      }
      array2 = array2.sort(function(a, b) {
        {
          return a - b;
        }
      });
      var n = array2.length;
      if (k < 1 / (n + 1) || k > 1 - 1 / (n + 1)) {
        return error2.num;
      }
      var l = k * (n + 1) - 1;
      var fl2 = Math.floor(l);
      return utils.cleanFloat(l === fl2 ? array2[l] : array2[fl2] + (l - fl2) * (array2[fl2 + 1] - array2[fl2]));
    };
    exports.PERCENTILE.INC = function(array2, k) {
      array2 = utils.parseNumberArray(utils.flatten(array2));
      k = utils.parseNumber(k);
      if (utils.anyIsError(array2, k)) {
        return error2.value;
      }
      array2 = array2.sort(function(a, b) {
        return a - b;
      });
      var n = array2.length;
      var l = k * (n - 1);
      var fl2 = Math.floor(l);
      return utils.cleanFloat(l === fl2 ? array2[l] : array2[fl2] + (l - fl2) * (array2[fl2 + 1] - array2[fl2]));
    };
    exports.PERCENTRANK = {};
    exports.PERCENTRANK.EXC = function(array2, x2, significance) {
      significance = significance === void 0 ? 3 : significance;
      array2 = utils.parseNumberArray(utils.flatten(array2));
      x2 = utils.parseNumber(x2);
      significance = utils.parseNumber(significance);
      if (utils.anyIsError(array2, x2, significance)) {
        return error2.value;
      }
      array2 = array2.sort(function(a, b) {
        return a - b;
      });
      var uniques = misc.UNIQUE.apply(null, array2);
      var n = array2.length;
      var m = uniques.length;
      var power = Math.pow(10, significance);
      var result = 0;
      var match = false;
      var i2 = 0;
      while (!match && i2 < m) {
        if (x2 === uniques[i2]) {
          result = (array2.indexOf(uniques[i2]) + 1) / (n + 1);
          match = true;
        } else if (x2 >= uniques[i2] && (x2 < uniques[i2 + 1] || i2 === m - 1)) {
          result = (array2.indexOf(uniques[i2]) + 1 + (x2 - uniques[i2]) / (uniques[i2 + 1] - uniques[i2])) / (n + 1);
          match = true;
        }
        i2++;
      }
      return Math.floor(result * power) / power;
    };
    exports.PERCENTRANK.INC = function(array2, x2, significance) {
      significance = significance === void 0 ? 3 : significance;
      array2 = utils.parseNumberArray(utils.flatten(array2));
      x2 = utils.parseNumber(x2);
      significance = utils.parseNumber(significance);
      if (utils.anyIsError(array2, x2, significance)) {
        return error2.value;
      }
      array2 = array2.sort(function(a, b) {
        return a - b;
      });
      var uniques = misc.UNIQUE.apply(null, array2);
      var n = array2.length;
      var m = uniques.length;
      var power = Math.pow(10, significance);
      var result = 0;
      var match = false;
      var i2 = 0;
      while (!match && i2 < m) {
        if (x2 === uniques[i2]) {
          result = array2.indexOf(uniques[i2]) / (n - 1);
          match = true;
        } else if (x2 >= uniques[i2] && (x2 < uniques[i2 + 1] || i2 === m - 1)) {
          result = (array2.indexOf(uniques[i2]) + (x2 - uniques[i2]) / (uniques[i2 + 1] - uniques[i2])) / (n - 1);
          match = true;
        }
        i2++;
      }
      return Math.floor(result * power) / power;
    };
    exports.PERMUT = function(number3, number_chosen) {
      number3 = utils.parseNumber(number3);
      number_chosen = utils.parseNumber(number_chosen);
      if (utils.anyIsError(number3, number_chosen)) {
        return error2.value;
      }
      return mathTrig.FACT(number3) / mathTrig.FACT(number3 - number_chosen);
    };
    exports.PERMUTATIONA = function(number3, number_chosen) {
      number3 = utils.parseNumber(number3);
      number_chosen = utils.parseNumber(number_chosen);
      if (utils.anyIsError(number3, number_chosen)) {
        return error2.value;
      }
      return Math.pow(number3, number_chosen);
    };
    exports.PHI = function(x2) {
      x2 = utils.parseNumber(x2);
      if (x2 instanceof Error) {
        return error2.value;
      }
      return Math.exp(-0.5 * x2 * x2) / SQRT2PI;
    };
    exports.POISSON = {};
    exports.POISSON.DIST = function(x2, mean, cumulative) {
      x2 = utils.parseNumber(x2);
      mean = utils.parseNumber(mean);
      if (utils.anyIsError(x2, mean)) {
        return error2.value;
      }
      return cumulative ? jStat.poisson.cdf(x2, mean) : jStat.poisson.pdf(x2, mean);
    };
    exports.PROB = function(range, probability, lower, upper) {
      if (lower === void 0) {
        return 0;
      }
      upper = upper === void 0 ? lower : upper;
      range = utils.parseNumberArray(utils.flatten(range));
      probability = utils.parseNumberArray(utils.flatten(probability));
      lower = utils.parseNumber(lower);
      upper = utils.parseNumber(upper);
      if (utils.anyIsError(range, probability, lower, upper)) {
        return error2.value;
      }
      if (lower === upper) {
        return range.indexOf(lower) >= 0 ? probability[range.indexOf(lower)] : 0;
      }
      var sorted = range.sort(function(a, b) {
        return a - b;
      });
      var n = sorted.length;
      var result = 0;
      for (var i2 = 0; i2 < n; i2++) {
        if (sorted[i2] >= lower && sorted[i2] <= upper) {
          result += probability[range.indexOf(sorted[i2])];
        }
      }
      return result;
    };
    exports.QUARTILE = {};
    exports.QUARTILE.EXC = function(range, quart) {
      range = utils.parseNumberArray(utils.flatten(range));
      quart = utils.parseNumber(quart);
      if (utils.anyIsError(range, quart)) {
        return error2.value;
      }
      switch (quart) {
        case 1:
          return exports.PERCENTILE.EXC(range, 0.25);
        case 2:
          return exports.PERCENTILE.EXC(range, 0.5);
        case 3:
          return exports.PERCENTILE.EXC(range, 0.75);
        default:
          return error2.num;
      }
    };
    exports.QUARTILE.INC = function(range, quart) {
      range = utils.parseNumberArray(utils.flatten(range));
      quart = utils.parseNumber(quart);
      if (utils.anyIsError(range, quart)) {
        return error2.value;
      }
      switch (quart) {
        case 1:
          return exports.PERCENTILE.INC(range, 0.25);
        case 2:
          return exports.PERCENTILE.INC(range, 0.5);
        case 3:
          return exports.PERCENTILE.INC(range, 0.75);
        default:
          return error2.num;
      }
    };
    exports.RANK = {};
    exports.RANK.AVG = function(number3, range, order) {
      number3 = utils.parseNumber(number3);
      range = utils.parseNumberArray(utils.flatten(range));
      if (utils.anyIsError(number3, range)) {
        return error2.value;
      }
      range = utils.flatten(range);
      order = order || false;
      var sort = order ? function(a, b) {
        return a - b;
      } : function(a, b) {
        return b - a;
      };
      range = range.sort(sort);
      var length = range.length;
      var count = 0;
      for (var i2 = 0; i2 < length; i2++) {
        if (range[i2] === number3) {
          count++;
        }
      }
      return count > 1 ? (2 * range.indexOf(number3) + count + 1) / 2 : range.indexOf(number3) + 1;
    };
    exports.RANK.EQ = function(number3, range, order) {
      number3 = utils.parseNumber(number3);
      range = utils.parseNumberArray(utils.flatten(range));
      if (utils.anyIsError(number3, range)) {
        return error2.value;
      }
      order = order || false;
      var sort = order ? function(a, b) {
        return a - b;
      } : function(a, b) {
        return b - a;
      };
      range = range.sort(sort);
      return range.indexOf(number3) + 1;
    };
    exports.ROW = function(matrix, index) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (index < 0) {
        return error2.num;
      }
      if (!(matrix instanceof Array) || typeof index !== "number") {
        return error2.value;
      }
      if (matrix.length === 0) {
        return void 0;
      }
      return jStat.row(matrix, index);
    };
    exports.ROWS = function(matrix) {
      if (arguments.length !== 1) {
        return error2.na;
      }
      if (!(matrix instanceof Array)) {
        return error2.value;
      }
      if (matrix.length === 0) {
        return 0;
      }
      return jStat.rows(matrix);
    };
    exports.RSQ = function(data_x, data_y) {
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      if (utils.anyIsError(data_x, data_y)) {
        return error2.value;
      }
      return Math.pow(exports.PEARSON(data_x, data_y), 2);
    };
    exports.SKEW = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var mean = jStat.mean(range);
      var n = range.length;
      var sigma = 0;
      for (var i2 = 0; i2 < n; i2++) {
        sigma += Math.pow(range[i2] - mean, 3);
      }
      return n * sigma / ((n - 1) * (n - 2) * Math.pow(jStat.stdev(range, true), 3));
    };
    exports.SKEW.P = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var mean = jStat.mean(range);
      var n = range.length;
      var m2 = 0;
      var m3 = 0;
      for (var i2 = 0; i2 < n; i2++) {
        m3 += Math.pow(range[i2] - mean, 3);
        m2 += Math.pow(range[i2] - mean, 2);
      }
      m3 = m3 / n;
      m2 = m2 / n;
      return m3 / Math.pow(m2, 3 / 2);
    };
    exports.SLOPE = function(data_y, data_x) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(data_y, data_x)) {
        return error2.value;
      }
      var xmean = jStat.mean(data_x);
      var ymean = jStat.mean(data_y);
      var n = data_x.length;
      var num = 0;
      var den = 0;
      for (var i2 = 0; i2 < n; i2++) {
        num += (data_x[i2] - xmean) * (data_y[i2] - ymean);
        den += Math.pow(data_x[i2] - xmean, 2);
      }
      return num / den;
    };
    exports.SMALL = function(range, k) {
      range = utils.parseNumberArray(utils.flatten(range));
      k = utils.parseNumber(k);
      if (utils.anyIsError(range, k)) {
        return range;
      }
      return range.sort(function(a, b) {
        return a - b;
      })[k - 1];
    };
    exports.STANDARDIZE = function(x2, mean, sd) {
      x2 = utils.parseNumber(x2);
      mean = utils.parseNumber(mean);
      sd = utils.parseNumber(sd);
      if (utils.anyIsError(x2, mean, sd)) {
        return error2.value;
      }
      return (x2 - mean) / sd;
    };
    exports.STDEV = {};
    exports.STDEV.P = function() {
      var v = exports.VAR.P.apply(this, arguments);
      var result = Math.sqrt(v);
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.STDEV.S = function() {
      var v = exports.VAR.S.apply(this, arguments);
      var result = Math.sqrt(v);
      return result;
    };
    exports.STDEVA = function() {
      var v = exports.VARA.apply(this, arguments);
      var result = Math.sqrt(v);
      return result;
    };
    exports.STDEVPA = function() {
      var v = exports.VARPA.apply(this, arguments);
      var result = Math.sqrt(v);
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.STEYX = function(data_y, data_x) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      if (utils.anyIsError(data_y, data_x)) {
        return error2.value;
      }
      var xmean = jStat.mean(data_x);
      var ymean = jStat.mean(data_y);
      var n = data_x.length;
      var lft = 0;
      var num = 0;
      var den = 0;
      for (var i2 = 0; i2 < n; i2++) {
        lft += Math.pow(data_y[i2] - ymean, 2);
        num += (data_x[i2] - xmean) * (data_y[i2] - ymean);
        den += Math.pow(data_x[i2] - xmean, 2);
      }
      return Math.sqrt((lft - num * num / den) / (n - 2));
    };
    exports.TRANSPOSE = function(matrix) {
      if (!matrix) {
        return error2.na;
      }
      return jStat.transpose(matrix);
    };
    exports.T = text.T;
    exports.T.DIST = function(x2, df, tails) {
      if (tails !== 1 && tails !== 2) {
        return error2.num;
      }
      return tails === 1 ? exports.T.DIST.RT(x2, df) : exports.T.DIST["2T"](x2, df);
    };
    exports.T.DIST["2T"] = function(x2, df) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (x2 < 0 || df < 1) {
        return error2.num;
      }
      if (typeof x2 !== "number" || typeof df !== "number") {
        return error2.value;
      }
      return (1 - jStat.studentt.cdf(x2, df)) * 2;
    };
    exports.T.DIST.RT = function(x2, df) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (x2 < 0 || df < 1) {
        return error2.num;
      }
      if (typeof x2 !== "number" || typeof df !== "number") {
        return error2.value;
      }
      return 1 - jStat.studentt.cdf(x2, df);
    };
    exports.T.INV = function(probability, df) {
      probability = utils.parseNumber(probability);
      df = utils.parseNumber(df);
      if (utils.anyIsError(probability, df)) {
        return error2.value;
      }
      return jStat.studentt.inv(probability, df);
    };
    exports.T.INV["2T"] = function(probability, df) {
      probability = utils.parseNumber(probability);
      df = utils.parseNumber(df);
      if (probability <= 0 || probability > 1 || df < 1) {
        return error2.num;
      }
      if (utils.anyIsError(probability, df)) {
        return error2.value;
      }
      return Math.abs(jStat.studentt.inv(probability / 2, df));
    };
    exports.T.TEST = function(data_x, data_y) {
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      if (utils.anyIsError(data_x, data_y)) {
        return error2.value;
      }
      var mean_x = jStat.mean(data_x);
      var mean_y = jStat.mean(data_y);
      var s_x = 0;
      var s_y = 0;
      var i2;
      for (i2 = 0; i2 < data_x.length; i2++) {
        s_x += Math.pow(data_x[i2] - mean_x, 2);
      }
      for (i2 = 0; i2 < data_y.length; i2++) {
        s_y += Math.pow(data_y[i2] - mean_y, 2);
      }
      s_x = s_x / (data_x.length - 1);
      s_y = s_y / (data_y.length - 1);
      var t = Math.abs(mean_x - mean_y) / Math.sqrt(s_x / data_x.length + s_y / data_y.length);
      return exports.T.DIST["2T"](t, data_x.length + data_y.length - 2);
    };
    exports.TREND = function(data_y, data_x, new_data_x) {
      data_y = utils.parseNumberArray(utils.flatten(data_y));
      data_x = utils.parseNumberArray(utils.flatten(data_x));
      new_data_x = utils.parseNumberArray(utils.flatten(new_data_x));
      if (utils.anyIsError(data_y, data_x, new_data_x)) {
        return error2.value;
      }
      var linest = exports.LINEST(data_y, data_x);
      var m = linest[0];
      var b = linest[1];
      var result = [];
      new_data_x.forEach(function(x2) {
        result.push(m * x2 + b);
      });
      return result;
    };
    exports.TRIMMEAN = function(range, percent) {
      range = utils.parseNumberArray(utils.flatten(range));
      percent = utils.parseNumber(percent);
      if (utils.anyIsError(range, percent)) {
        return error2.value;
      }
      var trim = mathTrig.FLOOR(range.length * percent, 2) / 2;
      return jStat.mean(utils.initial(utils.rest(range.sort(function(a, b) {
        return a - b;
      }), trim), trim));
    };
    exports.VAR = {};
    exports.VAR.P = function() {
      var range = utils.numbers(utils.flatten(arguments));
      var n = range.length;
      var sigma = 0;
      var mean = exports.AVERAGE(range);
      var result;
      for (var i2 = 0; i2 < n; i2++) {
        sigma += Math.pow(range[i2] - mean, 2);
      }
      result = sigma / n;
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.VAR.S = function() {
      var range = utils.numbers(utils.flatten(arguments));
      var n = range.length;
      var sigma = 0;
      var mean = exports.AVERAGE(range);
      for (var i2 = 0; i2 < n; i2++) {
        sigma += Math.pow(range[i2] - mean, 2);
      }
      return sigma / (n - 1);
    };
    exports.VARA = function() {
      var range = utils.flatten(arguments);
      var n = range.length;
      var sigma = 0;
      var count = 0;
      var mean = exports.AVERAGEA(range);
      for (var i2 = 0; i2 < n; i2++) {
        var el = range[i2];
        if (typeof el === "number") {
          sigma += Math.pow(el - mean, 2);
        } else if (el === true) {
          sigma += Math.pow(1 - mean, 2);
        } else {
          sigma += Math.pow(0 - mean, 2);
        }
        if (el !== null) {
          count++;
        }
      }
      return sigma / (count - 1);
    };
    exports.VARPA = function() {
      var range = utils.flatten(arguments);
      var n = range.length;
      var sigma = 0;
      var count = 0;
      var mean = exports.AVERAGEA(range);
      var result;
      for (var i2 = 0; i2 < n; i2++) {
        var el = range[i2];
        if (typeof el === "number") {
          sigma += Math.pow(el - mean, 2);
        } else if (el === true) {
          sigma += Math.pow(1 - mean, 2);
        } else {
          sigma += Math.pow(0 - mean, 2);
        }
        if (el !== null) {
          count++;
        }
      }
      result = sigma / count;
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.WEIBULL = {};
    exports.WEIBULL.DIST = function(x2, alpha, beta, cumulative) {
      x2 = utils.parseNumber(x2);
      alpha = utils.parseNumber(alpha);
      beta = utils.parseNumber(beta);
      if (utils.anyIsError(x2, alpha, beta)) {
        return error2.value;
      }
      return cumulative ? 1 - Math.exp(-Math.pow(x2 / beta, alpha)) : Math.pow(x2, alpha - 1) * Math.exp(-Math.pow(x2 / beta, alpha)) * alpha / Math.pow(beta, alpha);
    };
    exports.Z = {};
    exports.Z.TEST = function(range, x2, sd) {
      range = utils.parseNumberArray(utils.flatten(range));
      x2 = utils.parseNumber(x2);
      if (utils.anyIsError(range, x2)) {
        return error2.value;
      }
      sd = sd || exports.STDEV.S(range);
      var n = range.length;
      return 1 - exports.NORM.S.DIST((exports.AVERAGE(range) - x2) / (sd / Math.sqrt(n)), true);
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/information.js
var require_information = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/information.js"(exports) {
    var error2 = require_error2();
    exports.CELL = function() {
      throw new Error("CELL is not implemented");
    };
    exports.ERROR = {};
    exports.ERROR.TYPE = function(error_val) {
      switch (error_val) {
        case error2.nil:
          return 1;
        case error2.div0:
          return 2;
        case error2.value:
          return 3;
        case error2.ref:
          return 4;
        case error2.name:
          return 5;
        case error2.num:
          return 6;
        case error2.na:
          return 7;
        case error2.data:
          return 8;
      }
      return error2.na;
    };
    exports.INFO = function() {
      throw new Error("INFO is not implemented");
    };
    exports.ISBLANK = function(value) {
      return value === null;
    };
    exports.ISBINARY = function(number3) {
      return /^[01]{1,10}$/.test(number3);
    };
    exports.ISERR = function(value) {
      return [error2.value, error2.ref, error2.div0, error2.num, error2.name, error2.nil].indexOf(value) >= 0 || typeof value === "number" && (isNaN(value) || !isFinite(value));
    };
    exports.ISERROR = function(value) {
      return exports.ISERR(value) || value === error2.na;
    };
    exports.ISEVEN = function(number3) {
      return Math.floor(Math.abs(number3)) & 1 ? false : true;
    };
    exports.ISFORMULA = function() {
      throw new Error("ISFORMULA is not implemented");
    };
    exports.ISLOGICAL = function(value) {
      return value === true || value === false;
    };
    exports.ISNA = function(value) {
      return value === error2.na;
    };
    exports.ISNONTEXT = function(value) {
      return typeof value !== "string";
    };
    exports.ISNUMBER = function(value) {
      return typeof value === "number" && !isNaN(value) && isFinite(value);
    };
    exports.ISODD = function(number3) {
      return Math.floor(Math.abs(number3)) & 1 ? true : false;
    };
    exports.ISREF = function() {
      throw new Error("ISREF is not implemented");
    };
    exports.ISTEXT = function(value) {
      return typeof value === "string";
    };
    exports.N = function(value) {
      if (this.ISNUMBER(value)) {
        return value;
      }
      if (value instanceof Date) {
        return value.getTime();
      }
      if (value === true) {
        return 1;
      }
      if (value === false) {
        return 0;
      }
      if (this.ISERROR(value)) {
        return value;
      }
      return 0;
    };
    exports.NA = function() {
      return error2.na;
    };
    exports.SHEET = function() {
      throw new Error("SHEET is not implemented");
    };
    exports.SHEETS = function() {
      throw new Error("SHEETS is not implemented");
    };
    exports.TYPE = function(value) {
      if (this.ISNUMBER(value)) {
        return 1;
      }
      if (this.ISTEXT(value)) {
        return 2;
      }
      if (this.ISLOGICAL(value)) {
        return 4;
      }
      if (this.ISERROR(value)) {
        return 16;
      }
      if (Array.isArray(value)) {
        return 64;
      }
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/math-trig.js
var require_math_trig = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/math-trig.js"(exports) {
    var utils = require_common();
    var error2 = require_error2();
    var statistical = require_statistical();
    var information = require_information();
    var evalExpression = require_criteria_eval();
    exports.ABS = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.abs(number3);
      return result;
    };
    exports.ACOS = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.acos(number3);
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.ACOSH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.log(number3 + Math.sqrt(number3 * number3 - 1));
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.ACOT = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.atan(1 / number3);
      return result;
    };
    exports.ACOTH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = 0.5 * Math.log((number3 + 1) / (number3 - 1));
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.AGGREGATE = function(function_num, options, ref1, ref2) {
      function_num = utils.parseNumber(function_num);
      options = utils.parseNumber(function_num);
      if (utils.anyIsError(function_num, options)) {
        return error2.value;
      }
      switch (function_num) {
        case 1:
          return statistical.AVERAGE(ref1);
        case 2:
          return statistical.COUNT(ref1);
        case 3:
          return statistical.COUNTA(ref1);
        case 4:
          return statistical.MAX(ref1);
        case 5:
          return statistical.MIN(ref1);
        case 6:
          return exports.PRODUCT(ref1);
        case 7:
          return statistical.STDEV.S(ref1);
        case 8:
          return statistical.STDEV.P(ref1);
        case 9:
          return exports.SUM(ref1);
        case 10:
          return statistical.VAR.S(ref1);
        case 11:
          return statistical.VAR.P(ref1);
        case 12:
          return statistical.MEDIAN(ref1);
        case 13:
          return statistical.MODE.SNGL(ref1);
        case 14:
          return statistical.LARGE(ref1, ref2);
        case 15:
          return statistical.SMALL(ref1, ref2);
        case 16:
          return statistical.PERCENTILE.INC(ref1, ref2);
        case 17:
          return statistical.QUARTILE.INC(ref1, ref2);
        case 18:
          return statistical.PERCENTILE.EXC(ref1, ref2);
        case 19:
          return statistical.QUARTILE.EXC(ref1, ref2);
      }
    };
    exports.ARABIC = function(text) {
      if (text === void 0 || text === null) {
        return 0;
      }
      if (text instanceof Error) {
        return text;
      }
      if (!/^M*(?:D?C{0,3}|C[MD])(?:L?X{0,3}|X[CL])(?:V?I{0,3}|I[XV])$/.test(text)) {
        return error2.value;
      }
      var r = 0;
      text.replace(/[MDLV]|C[MD]?|X[CL]?|I[XV]?/g, function(i2) {
        r += {
          M: 1e3,
          CM: 900,
          D: 500,
          CD: 400,
          C: 100,
          XC: 90,
          L: 50,
          XL: 40,
          X: 10,
          IX: 9,
          V: 5,
          IV: 4,
          I: 1
        }[i2];
      });
      return r;
    };
    exports.ASIN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.asin(number3);
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.ASINH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.log(number3 + Math.sqrt(number3 * number3 + 1));
    };
    exports.ATAN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.atan(number3);
    };
    exports.ATAN2 = function(number_x, number_y) {
      number_x = utils.parseNumber(number_x);
      number_y = utils.parseNumber(number_y);
      var anyError = utils.anyError(number_x, number_y);
      if (anyError) {
        return anyError;
      }
      return Math.atan2(number_x, number_y);
    };
    exports.ATANH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var result = Math.log((1 + number3) / (1 - number3)) / 2;
      if (isNaN(result)) {
        result = error2.num;
      }
      return result;
    };
    exports.BASE = function(number3, radix, min_length) {
      number3 = utils.parseNumber(number3);
      radix = utils.parseNumber(radix);
      min_length = utils.parseNumber(min_length);
      var anyError = utils.anyError(number3, radix, min_length);
      if (anyError) {
        return anyError;
      }
      if (radix === 0) {
        return error2.num;
      }
      var result = number3.toString(radix);
      return new Array(Math.max(min_length + 1 - result.length, 0)).join("0") + result;
    };
    exports.CEILING = function(number3, significance, mode) {
      number3 = utils.parseNumber(number3);
      significance = utils.parseNumber(significance);
      mode = utils.parseNumber(mode);
      var anyError = utils.anyError(number3, significance, mode);
      if (anyError) {
        return anyError;
      }
      if (significance === 0) {
        return 0;
      }
      significance = Math.abs(significance);
      var precision = -Math.floor(Math.log(significance) / Math.log(10));
      if (number3 >= 0) {
        return exports.ROUND(Math.ceil(number3 / significance) * significance, precision);
      } else {
        if (mode === 0) {
          return -exports.ROUND(Math.floor(Math.abs(number3) / significance) * significance, precision);
        } else {
          return -exports.ROUND(Math.ceil(Math.abs(number3) / significance) * significance, precision);
        }
      }
    };
    exports.CEILING.MATH = exports.CEILING;
    exports.CEILING.PRECISE = exports.CEILING;
    exports.COMBIN = function(number3, number_chosen) {
      number3 = utils.parseNumber(number3);
      number_chosen = utils.parseNumber(number_chosen);
      var anyError = utils.anyError(number3, number_chosen);
      if (anyError) {
        return anyError;
      }
      if (number3 < number_chosen) {
        return error2.num;
      }
      return exports.FACT(number3) / (exports.FACT(number_chosen) * exports.FACT(number3 - number_chosen));
    };
    exports.COMBINA = function(number3, number_chosen) {
      number3 = utils.parseNumber(number3);
      number_chosen = utils.parseNumber(number_chosen);
      var anyError = utils.anyError(number3, number_chosen);
      if (anyError) {
        return anyError;
      }
      if (number3 < number_chosen) {
        return error2.num;
      }
      return number3 === 0 && number_chosen === 0 ? 1 : exports.COMBIN(number3 + number_chosen - 1, number3 - 1);
    };
    exports.COS = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.cos(number3);
    };
    exports.COSH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return (Math.exp(number3) + Math.exp(-number3)) / 2;
    };
    exports.COT = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.div0;
      }
      return 1 / Math.tan(number3);
    };
    exports.COTH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.div0;
      }
      var e2 = Math.exp(2 * number3);
      return (e2 + 1) / (e2 - 1);
    };
    exports.CSC = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.div0;
      }
      return 1 / Math.sin(number3);
    };
    exports.CSCH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.div0;
      }
      return 2 / (Math.exp(number3) - Math.exp(-number3));
    };
    exports.DECIMAL = function(number3, radix) {
      if (arguments.length < 1) {
        return error2.value;
      }
      number3 = utils.parseNumber(number3);
      radix = utils.parseNumber(radix);
      var anyError = utils.anyError(number3, radix);
      if (anyError) {
        return anyError;
      }
      if (radix === 0) {
        return error2.num;
      }
      return parseInt(number3, radix);
    };
    exports.DEGREES = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return number3 * 180 / Math.PI;
    };
    exports.EVEN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return exports.CEILING(number3, -2, -1);
    };
    exports.EXP = function(number3) {
      if (arguments.length < 1) {
        return error2.na;
      }
      if (arguments.length > 1) {
        return error2.error;
      }
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      number3 = Math.exp(number3);
      return number3;
    };
    var MEMOIZED_FACT = [];
    exports.FACT = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var n = Math.floor(number3);
      if (n === 0 || n === 1) {
        return 1;
      } else if (MEMOIZED_FACT[n] > 0) {
        return MEMOIZED_FACT[n];
      } else {
        MEMOIZED_FACT[n] = exports.FACT(n - 1) * n;
        return MEMOIZED_FACT[n];
      }
    };
    exports.FACTDOUBLE = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var n = Math.floor(number3);
      if (n <= 0) {
        return 1;
      } else {
        return n * exports.FACTDOUBLE(n - 2);
      }
    };
    exports.FLOOR = function(number3, significance) {
      number3 = utils.parseNumber(number3);
      significance = utils.parseNumber(significance);
      var anyError = utils.anyError(number3, significance);
      if (anyError) {
        return anyError;
      }
      if (significance === 0) {
        return 0;
      }
      if (!(number3 >= 0 && significance > 0) && !(number3 <= 0 && significance < 0)) {
        return error2.num;
      }
      significance = Math.abs(significance);
      var precision = -Math.floor(Math.log(significance) / Math.log(10));
      if (number3 >= 0) {
        return exports.ROUND(Math.floor(number3 / significance) * significance, precision);
      } else {
        return -exports.ROUND(Math.ceil(Math.abs(number3) / significance), precision);
      }
    };
    exports.FLOOR.MATH = function(number3, significance, mode) {
      if (significance instanceof Error) {
        return significance;
      }
      significance = significance === void 0 ? 0 : significance;
      number3 = utils.parseNumber(number3);
      significance = utils.parseNumber(significance);
      mode = utils.parseNumber(mode);
      var anyError = utils.anyError(number3, significance, mode);
      if (anyError) {
        return anyError;
      }
      if (significance === 0) {
        return 0;
      }
      significance = significance ? Math.abs(significance) : 1;
      var precision = -Math.floor(Math.log(significance) / Math.log(10));
      if (number3 >= 0) {
        return exports.ROUND(Math.floor(number3 / significance) * significance, precision);
      } else if (mode === 0 || mode === void 0) {
        return -exports.ROUND(Math.ceil(Math.abs(number3) / significance) * significance, precision);
      }
      return -exports.ROUND(Math.floor(Math.abs(number3) / significance) * significance, precision);
    };
    exports.FLOOR.PRECISE = exports.FLOOR.MATH;
    exports.GCD = function() {
      var range = utils.parseNumberArray(utils.flatten(arguments));
      if (range instanceof Error) {
        return range;
      }
      var n = range.length;
      var r0 = range[0];
      var x2 = r0 < 0 ? -r0 : r0;
      for (var i2 = 1; i2 < n; i2++) {
        var ri = range[i2];
        var y = ri < 0 ? -ri : ri;
        while (x2 && y) {
          if (x2 > y) {
            x2 %= y;
          } else {
            y %= x2;
          }
        }
        x2 += y;
      }
      return x2;
    };
    exports.INT = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.floor(number3);
    };
    exports.ISO = {
      CEILING: exports.CEILING
    };
    exports.LCM = function() {
      var o = utils.parseNumberArray(utils.flatten(arguments));
      if (o instanceof Error) {
        return o;
      }
      for (var i2, j, n, d, r = 1; (n = o.pop()) !== void 0; ) {
        if (n === 0) {
          return 0;
        }
        while (n > 1) {
          if (n % 2) {
            for (i2 = 3, j = Math.floor(Math.sqrt(n)); i2 <= j && n % i2; i2 += 2) {
            }
            d = i2 <= j ? i2 : n;
          } else {
            d = 2;
          }
          for (n /= d, r *= d, i2 = o.length; i2; o[--i2] % d === 0 && (o[i2] /= d) === 1 && o.splice(i2, 1)) {
          }
        }
      }
      return r;
    };
    exports.LN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.num;
      }
      return Math.log(number3);
    };
    exports.LN10 = function() {
      return Math.log(10);
    };
    exports.LN2 = function() {
      return Math.log(2);
    };
    exports.LOG10E = function() {
      return Math.LOG10E;
    };
    exports.LOG2E = function() {
      return Math.LOG2E;
    };
    exports.LOG = function(number3, base) {
      number3 = utils.parseNumber(number3);
      base = utils.parseNumber(base);
      var anyError = utils.anyError(number3, base);
      if (anyError) {
        return anyError;
      }
      if (number3 === 0 || base === 0) {
        return error2.num;
      }
      return Math.log(number3) / Math.log(base);
    };
    exports.LOG10 = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 === 0) {
        return error2.num;
      }
      return Math.log(number3) / Math.log(10);
    };
    exports.MOD = function(dividend, divisor) {
      dividend = utils.parseNumber(dividend);
      divisor = utils.parseNumber(divisor);
      var anyError = utils.anyError(dividend, divisor);
      if (anyError) {
        return anyError;
      }
      if (divisor === 0) {
        return error2.div0;
      }
      var modulus = Math.abs(dividend % divisor);
      modulus = dividend < 0 ? divisor - modulus : modulus;
      return divisor > 0 ? modulus : -modulus;
    };
    exports.MROUND = function(number3, multiple) {
      number3 = utils.parseNumber(number3);
      multiple = utils.parseNumber(multiple);
      var anyError = utils.anyError(number3, multiple);
      if (anyError) {
        return anyError;
      }
      if (number3 * multiple === 0) {
        return 0;
      }
      if (number3 * multiple < 0) {
        return error2.num;
      }
      return Math.round(number3 / multiple) * multiple;
    };
    exports.MULTINOMIAL = function() {
      var args = utils.parseNumberArray(utils.flatten(arguments));
      if (args instanceof Error) {
        return args;
      }
      var sum = 0;
      var divisor = 1;
      for (var i2 = 0; i2 < args.length; i2++) {
        sum += args[i2];
        divisor *= exports.FACT(args[i2]);
      }
      return exports.FACT(sum) / divisor;
    };
    exports.ODD = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var temp = Math.ceil(Math.abs(number3));
      temp = temp & 1 ? temp : temp + 1;
      return number3 >= 0 ? temp : -temp;
    };
    exports.PI = function() {
      return Math.PI;
    };
    exports.E = function() {
      return Math.E;
    };
    exports.POWER = function(number3, power) {
      number3 = utils.parseNumber(number3);
      power = utils.parseNumber(power);
      var anyError = utils.anyError(number3, power);
      if (anyError) {
        return anyError;
      }
      if (number3 === 0 && power === 0) {
        return error2.num;
      }
      var result = Math.pow(number3, power);
      if (isNaN(result)) {
        return error2.num;
      }
      return result;
    };
    exports.PRODUCT = function() {
      var flatArguments = utils.flatten(arguments);
      var flatArgumentsDefined = flatArguments.filter(function(arg) {
        return arg !== void 0 && arg !== null;
      });
      if (flatArgumentsDefined.length === 0) {
        return 0;
      }
      var args = utils.parseNumberArray(flatArgumentsDefined);
      if (args instanceof Error) {
        return args;
      }
      var result = 1;
      for (var i2 = 0; i2 < args.length; i2++) {
        result *= args[i2];
      }
      return result;
    };
    exports.QUOTIENT = function(numerator, denominator) {
      numerator = utils.parseNumber(numerator);
      denominator = utils.parseNumber(denominator);
      var anyError = utils.anyError(numerator, denominator);
      if (anyError) {
        return anyError;
      }
      return parseInt(numerator / denominator, 10);
    };
    exports.RADIANS = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return number3 * Math.PI / 180;
    };
    exports.RAND = function() {
      return Math.random();
    };
    exports.RANDBETWEEN = function(bottom, top) {
      bottom = utils.parseNumber(bottom);
      top = utils.parseNumber(top);
      var anyError = utils.anyError(bottom, top);
      if (anyError) {
        return anyError;
      }
      return bottom + Math.ceil((top - bottom + 1) * Math.random()) - 1;
    };
    exports.ROMAN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var digits = String(number3).split("");
      var key = ["", "C", "CC", "CCC", "CD", "D", "DC", "DCC", "DCCC", "CM", "", "X", "XX", "XXX", "XL", "L", "LX", "LXX", "LXXX", "XC", "", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
      var roman = "";
      var i2 = 3;
      while (i2--) {
        roman = (key[+digits.pop() + i2 * 10] || "") + roman;
      }
      return new Array(+digits.join("") + 1).join("M") + roman;
    };
    exports.ROUND = function(number3, digits) {
      number3 = utils.parseNumber(number3);
      digits = utils.parseNumber(digits);
      var anyError = utils.anyError(number3, digits);
      if (anyError) {
        return anyError;
      }
      return Math.round(number3 * Math.pow(10, digits)) / Math.pow(10, digits);
    };
    exports.ROUNDDOWN = function(number3, digits) {
      number3 = utils.parseNumber(number3);
      digits = utils.parseNumber(digits);
      var anyError = utils.anyError(number3, digits);
      if (anyError) {
        return anyError;
      }
      var sign = number3 > 0 ? 1 : -1;
      return sign * Math.floor(Math.abs(number3) * Math.pow(10, digits)) / Math.pow(10, digits);
    };
    exports.ROUNDUP = function(number3, digits) {
      number3 = utils.parseNumber(number3);
      digits = utils.parseNumber(digits);
      var anyError = utils.anyError(number3, digits);
      if (anyError) {
        return anyError;
      }
      var sign = number3 > 0 ? 1 : -1;
      return sign * Math.ceil(Math.abs(number3) * Math.pow(10, digits)) / Math.pow(10, digits);
    };
    exports.SEC = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return 1 / Math.cos(number3);
    };
    exports.SECH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return 2 / (Math.exp(number3) + Math.exp(-number3));
    };
    exports.SERIESSUM = function(x2, n, m, coefficients) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      m = utils.parseNumber(m);
      coefficients = utils.parseNumberArray(coefficients);
      if (utils.anyIsError(x2, n, m, coefficients)) {
        return error2.value;
      }
      var result = coefficients[0] * Math.pow(x2, n);
      for (var i2 = 1; i2 < coefficients.length; i2++) {
        result += coefficients[i2] * Math.pow(x2, n + i2 * m);
      }
      return result;
    };
    exports.SIGN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 < 0) {
        return -1;
      } else if (number3 === 0) {
        return 0;
      } else {
        return 1;
      }
    };
    exports.SIN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.sin(number3);
    };
    exports.SINH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return (Math.exp(number3) - Math.exp(-number3)) / 2;
    };
    exports.SQRT = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (number3 < 0) {
        return error2.num;
      }
      return Math.sqrt(number3);
    };
    exports.SQRTPI = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.sqrt(number3 * Math.PI);
    };
    exports.SQRT1_2 = function() {
      return 1 / Math.sqrt(2);
    };
    exports.SQRT2 = function() {
      return Math.sqrt(2);
    };
    exports.SUBTOTAL = function(function_code, ref1) {
      function_code = utils.parseNumber(function_code);
      if (function_code instanceof Error) {
        return function_code;
      }
      switch (function_code) {
        case 1:
          return statistical.AVERAGE(ref1);
        case 2:
          return statistical.COUNT(ref1);
        case 3:
          return statistical.COUNTA(ref1);
        case 4:
          return statistical.MAX(ref1);
        case 5:
          return statistical.MIN(ref1);
        case 6:
          return exports.PRODUCT(ref1);
        case 7:
          return statistical.STDEV.S(ref1);
        case 8:
          return statistical.STDEV.P(ref1);
        case 9:
          return exports.SUM(ref1);
        case 10:
          return statistical.VAR.S(ref1);
        case 11:
          return statistical.VAR.P(ref1);
        // no hidden values for us
        case 101:
          return statistical.AVERAGE(ref1);
        case 102:
          return statistical.COUNT(ref1);
        case 103:
          return statistical.COUNTA(ref1);
        case 104:
          return statistical.MAX(ref1);
        case 105:
          return statistical.MIN(ref1);
        case 106:
          return exports.PRODUCT(ref1);
        case 107:
          return statistical.STDEV.S(ref1);
        case 108:
          return statistical.STDEV.P(ref1);
        case 109:
          return exports.SUM(ref1);
        case 110:
          return statistical.VAR.S(ref1);
        case 111:
          return statistical.VAR.P(ref1);
      }
    };
    exports.ADD = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      num1 = utils.parseNumber(num1);
      num2 = utils.parseNumber(num2);
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 + num2;
    };
    exports.MINUS = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      num1 = utils.parseNumber(num1);
      num2 = utils.parseNumber(num2);
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 - num2;
    };
    exports.DIVIDE = function(dividend, divisor) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      dividend = utils.parseNumber(dividend);
      divisor = utils.parseNumber(divisor);
      var anyError = utils.anyError(dividend, divisor);
      if (anyError) {
        return anyError;
      }
      if (divisor === 0) {
        return error2.div0;
      }
      return dividend / divisor;
    };
    exports.MULTIPLY = function(factor1, factor2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      factor1 = utils.parseNumber(factor1);
      factor2 = utils.parseNumber(factor2);
      var anyError = utils.anyError(factor1, factor2);
      if (anyError) {
        return anyError;
      }
      return factor1 * factor2;
    };
    exports.GT = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (num1 instanceof Error) {
        return num1;
      }
      if (num2 instanceof Error) {
        return num2;
      }
      if (utils.anyIsString(num1, num2)) {
        num1 = utils.parseString(num1);
        num2 = utils.parseString(num2);
      } else {
        num1 = utils.parseNumber(num1);
        num2 = utils.parseNumber(num2);
      }
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 > num2;
    };
    exports.GTE = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (utils.anyIsString(num1, num2)) {
        num1 = utils.parseString(num1);
        num2 = utils.parseString(num2);
      } else {
        num1 = utils.parseNumber(num1);
        num2 = utils.parseNumber(num2);
      }
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 >= num2;
    };
    exports.LT = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (utils.anyIsString(num1, num2)) {
        num1 = utils.parseString(num1);
        num2 = utils.parseString(num2);
      } else {
        num1 = utils.parseNumber(num1);
        num2 = utils.parseNumber(num2);
      }
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 < num2;
    };
    exports.LTE = function(num1, num2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (utils.anyIsString(num1, num2)) {
        num1 = utils.parseString(num1);
        num2 = utils.parseString(num2);
      } else {
        num1 = utils.parseNumber(num1);
        num2 = utils.parseNumber(num2);
      }
      var anyError = utils.anyError(num1, num2);
      if (anyError) {
        return anyError;
      }
      return num1 <= num2;
    };
    exports.EQ = function(value1, value2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (value1 instanceof Error) {
        return value1;
      }
      if (value2 instanceof Error) {
        return value2;
      }
      if (value1 === null) {
        value1 = void 0;
      }
      if (value2 === null) {
        value2 = void 0;
      }
      return value1 === value2;
    };
    exports.NE = function(value1, value2) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      if (value1 instanceof Error) {
        return value1;
      }
      if (value2 instanceof Error) {
        return value2;
      }
      if (value1 === null) {
        value1 = void 0;
      }
      if (value2 === null) {
        value2 = void 0;
      }
      return value1 !== value2;
    };
    exports.POW = function(base, exponent) {
      if (arguments.length !== 2) {
        return error2.na;
      }
      return exports.POWER(base, exponent);
    };
    exports.SUM = function() {
      var result = 0;
      utils.arrayEach(utils.argsToArray(arguments), function(value) {
        if (result instanceof Error) {
          return false;
        } else if (value instanceof Error) {
          result = value;
        } else if (typeof value === "number") {
          result += value;
        } else if (typeof value === "string") {
          var parsed = parseFloat(value);
          !isNaN(parsed) && (result += parsed);
        } else if (Array.isArray(value)) {
          var inner_result = exports.SUM.apply(null, value);
          if (inner_result instanceof Error) {
            result = inner_result;
          } else {
            result += inner_result;
          }
        }
      });
      return result;
    };
    exports.SUMIF = function(range, criteria, sumRange) {
      range = utils.flatten(range);
      if (sumRange) {
        sumRange = utils.flatten(sumRange);
      } else {
        sumRange = range;
      }
      if (range instanceof Error) {
        return range;
      }
      if (criteria === void 0 || criteria === null || criteria instanceof Error) {
        return 0;
      }
      var result = 0;
      var isWildcard = criteria === "*";
      var tokenizedCriteria = isWildcard ? null : evalExpression.parse(criteria + "");
      for (var i2 = 0; i2 < range.length; i2++) {
        var value = range[i2];
        var sumValue = sumRange[i2];
        if (isWildcard) {
          result += value;
        } else {
          var tokens = [evalExpression.createToken(value, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
          result += evalExpression.compute(tokens) ? sumValue : 0;
        }
      }
      return result;
    };
    exports.SUMIFS = function() {
      var args = utils.argsToArray(arguments);
      var range = utils.parseNumberArray(utils.flatten(args.shift()));
      if (range instanceof Error) {
        return range;
      }
      var criterias = args;
      var criteriaLength = criterias.length / 2;
      for (var i2 = 0; i2 < criteriaLength; i2++) {
        criterias[i2 * 2] = utils.flatten(criterias[i2 * 2]);
      }
      var result = 0;
      for (var i2 = 0; i2 < range.length; i2++) {
        var isMeetCondition = false;
        for (var j = 0; j < criteriaLength; j++) {
          var valueToTest = criterias[j * 2][i2];
          var criteria = criterias[j * 2 + 1];
          var isWildcard = criteria === void 0 || criteria === "*";
          var computedResult = false;
          if (isWildcard) {
            computedResult = true;
          } else {
            var tokenizedCriteria = evalExpression.parse(criteria + "");
            var tokens = [evalExpression.createToken(valueToTest, evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
            computedResult = evalExpression.compute(tokens);
          }
          if (!computedResult) {
            isMeetCondition = false;
            break;
          }
          isMeetCondition = true;
        }
        if (isMeetCondition) {
          result += range[i2];
        }
      }
      return result;
    };
    exports.SUMPRODUCT = function() {
      if (!arguments || arguments.length === 0) {
        return error2.value;
      }
      var arrays = arguments.length + 1;
      var result = 0;
      var product;
      var k;
      var _i2;
      var _ij;
      for (var i2 = 0; i2 < arguments[0].length; i2++) {
        if (!(arguments[0][i2] instanceof Array)) {
          product = 1;
          for (k = 1; k < arrays; k++) {
            var _i_arg = arguments[k - 1][i2];
            if (_i_arg instanceof Error) {
              return _i_arg;
            }
            _i2 = utils.parseNumber(_i_arg);
            if (_i2 instanceof Error) {
              return _i2;
            }
            product *= _i2;
          }
          result += product;
        } else {
          for (var j = 0; j < arguments[0][i2].length; j++) {
            product = 1;
            for (k = 1; k < arrays; k++) {
              var _ij_arg = arguments[k - 1][i2][j];
              if (_ij_arg instanceof Error) {
                return _ij_arg;
              }
              _ij = utils.parseNumber(_ij_arg);
              if (_ij instanceof Error) {
                return _ij;
              }
              product *= _ij;
            }
            result += product;
          }
        }
      }
      return result;
    };
    exports.SUMSQ = function() {
      var numbers = utils.parseNumberArray(utils.flatten(arguments));
      if (numbers instanceof Error) {
        return numbers;
      }
      var result = 0;
      var length = numbers.length;
      for (var i2 = 0; i2 < length; i2++) {
        result += information.ISNUMBER(numbers[i2]) ? numbers[i2] * numbers[i2] : 0;
      }
      return result;
    };
    exports.SUMX2MY2 = function(array_x, array_y) {
      array_x = utils.parseNumberArray(utils.flatten(array_x));
      array_y = utils.parseNumberArray(utils.flatten(array_y));
      if (utils.anyIsError(array_x, array_y)) {
        return error2.value;
      }
      var result = 0;
      for (var i2 = 0; i2 < array_x.length; i2++) {
        result += array_x[i2] * array_x[i2] - array_y[i2] * array_y[i2];
      }
      return result;
    };
    exports.SUMX2PY2 = function(array_x, array_y) {
      array_x = utils.parseNumberArray(utils.flatten(array_x));
      array_y = utils.parseNumberArray(utils.flatten(array_y));
      if (utils.anyIsError(array_x, array_y)) {
        return error2.value;
      }
      var result = 0;
      array_x = utils.parseNumberArray(utils.flatten(array_x));
      array_y = utils.parseNumberArray(utils.flatten(array_y));
      for (var i2 = 0; i2 < array_x.length; i2++) {
        result += array_x[i2] * array_x[i2] + array_y[i2] * array_y[i2];
      }
      return result;
    };
    exports.SUMXMY2 = function(array_x, array_y) {
      array_x = utils.parseNumberArray(utils.flatten(array_x));
      array_y = utils.parseNumberArray(utils.flatten(array_y));
      if (utils.anyIsError(array_x, array_y)) {
        return error2.value;
      }
      var result = 0;
      array_x = utils.flatten(array_x);
      array_y = utils.flatten(array_y);
      for (var i2 = 0; i2 < array_x.length; i2++) {
        result += Math.pow(array_x[i2] - array_y[i2], 2);
      }
      return result;
    };
    exports.TAN = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      return Math.tan(number3);
    };
    exports.TANH = function(number3) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var e2 = Math.exp(2 * number3);
      return (e2 - 1) / (e2 + 1);
    };
    exports.TRUNC = function(number3, digits) {
      number3 = utils.parseNumber(number3);
      digits = utils.parseNumber(digits);
      var anyError = utils.anyError(number3, digits);
      if (anyError) {
        return anyError;
      }
      var sign = number3 > 0 ? 1 : -1;
      return sign * Math.floor(Math.abs(number3) * Math.pow(10, digits)) / Math.pow(10, digits);
    };
  }
});

// ../../../../node_modules/.pnpm/bessel@1.0.2/node_modules/bessel/bessel.js
var require_bessel = __commonJS({
  "../../../../node_modules/.pnpm/bessel@1.0.2/node_modules/bessel/bessel.js"(exports) {
    var BESSEL;
    (function(factory) {
      if (typeof DO_NOT_EXPORT_BESSEL === "undefined") {
        if ("object" === typeof exports) {
          factory(exports);
        } else if ("function" === typeof define && define.amd) {
          define(function() {
            var module2 = {};
            factory(module2);
            return module2;
          });
        } else {
          factory(BESSEL = {});
        }
      } else {
        factory(BESSEL = {});
      }
    })(function(BESSEL2) {
      BESSEL2.version = "1.0.2";
      var M = Math;
      function _horner(arr, v) {
        for (var i2 = 0, z = 0; i2 < arr.length; ++i2) z = v * z + arr[i2];
        return z;
      }
      function _bessel_iter(x2, n, f0, f1, sign) {
        if (n === 0) return f0;
        if (n === 1) return f1;
        var tdx = 2 / x2, f2 = f1;
        for (var o = 1; o < n; ++o) {
          f2 = f1 * o * tdx + sign * f0;
          f0 = f1;
          f1 = f2;
        }
        return f2;
      }
      function _bessel_wrap(bessel0, bessel1, name, nonzero, sign) {
        return function bessel(x2, n) {
          if (nonzero) {
            if (x2 === 0) return nonzero == 1 ? -Infinity : Infinity;
            else if (x2 < 0) return NaN;
          }
          if (n === 0) return bessel0(x2);
          if (n === 1) return bessel1(x2);
          if (n < 0) return NaN;
          n |= 0;
          var b0 = bessel0(x2), b1 = bessel1(x2);
          return _bessel_iter(x2, n, b0, b1, sign);
        };
      }
      var besselj = (function() {
        var W = 0.636619772;
        var b0_a1a = [57568490574, -13362590354, 6516196407e-1, -1121442418e-2, 77392.33017, -184.9052456].reverse();
        var b0_a2a = [57568490411, 1029532985, 9494680718e-3, 59272.64853, 267.8532712, 1].reverse();
        var b0_a1b = [1, -0.001098628627, 2734510407e-14, -2073370639e-15, 2093887211e-16].reverse();
        var b0_a2b = [-0.01562499995, 1430488765e-13, -6911147651e-15, 7621095161e-16, -934935152e-16].reverse();
        function bessel0(x2) {
          var a = 0, a1 = 0, a2 = 0, y = x2 * x2;
          if (x2 < 8) {
            a1 = _horner(b0_a1a, y);
            a2 = _horner(b0_a2a, y);
            a = a1 / a2;
          } else {
            var xx = x2 - 0.785398164;
            y = 64 / y;
            a1 = _horner(b0_a1b, y);
            a2 = _horner(b0_a2b, y);
            a = M.sqrt(W / x2) * (M.cos(xx) * a1 - M.sin(xx) * a2 * 8 / x2);
          }
          return a;
        }
        var b1_a1a = [72362614232, -7895059235, 2423968531e-1, -2972611439e-3, 15704.4826, -30.16036606].reverse();
        var b1_a2a = [144725228442, 2300535178, 1858330474e-2, 99447.43394, 376.9991397, 1].reverse();
        var b1_a1b = [1, 183105e-8, -3516396496e-14, 2457520174e-15, -240337019e-15].reverse();
        var b1_a2b = [0.04687499995, -2002690873e-13, 8449199096e-15, -88228987e-14, 105787412e-15].reverse();
        function bessel1(x2) {
          var a = 0, a1 = 0, a2 = 0, y = x2 * x2, xx = M.abs(x2) - 2.356194491;
          if (Math.abs(x2) < 8) {
            a1 = x2 * _horner(b1_a1a, y);
            a2 = _horner(b1_a2a, y);
            a = a1 / a2;
          } else {
            y = 64 / y;
            a1 = _horner(b1_a1b, y);
            a2 = _horner(b1_a2b, y);
            a = M.sqrt(W / M.abs(x2)) * (M.cos(xx) * a1 - M.sin(xx) * a2 * 8 / M.abs(x2));
            if (x2 < 0) a = -a;
          }
          return a;
        }
        return function besselj2(x2, n) {
          n = Math.round(n);
          if (!isFinite(x2)) return isNaN(x2) ? x2 : 0;
          if (n < 0) return (n % 2 ? -1 : 1) * besselj2(x2, -n);
          if (x2 < 0) return (n % 2 ? -1 : 1) * besselj2(-x2, n);
          if (n === 0) return bessel0(x2);
          if (n === 1) return bessel1(x2);
          if (x2 === 0) return 0;
          var ret = 0;
          if (x2 > n) {
            ret = _bessel_iter(x2, n, bessel0(x2), bessel1(x2), -1);
          } else {
            var m = 2 * M.floor((n + M.floor(M.sqrt(40 * n))) / 2);
            var jsum = false;
            var bjp = 0, sum = 0;
            var bj = 1, bjm = 0;
            var tox = 2 / x2;
            for (var j = m; j > 0; j--) {
              bjm = j * tox * bj - bjp;
              bjp = bj;
              bj = bjm;
              if (M.abs(bj) > 1e10) {
                bj *= 1e-10;
                bjp *= 1e-10;
                ret *= 1e-10;
                sum *= 1e-10;
              }
              if (jsum) sum += bj;
              jsum = !jsum;
              if (j == n) ret = bjp;
            }
            sum = 2 * sum - bj;
            ret /= sum;
          }
          return ret;
        };
      })();
      var bessely = (function() {
        var W = 0.636619772;
        var b0_a1a = [-2957821389, 7062834065, -5123598036e-1, 1087988129e-2, -86327.92757, 228.4622733].reverse();
        var b0_a2a = [40076544269, 7452499648e-1, 7189466438e-3, 47447.2647, 226.1030244, 1].reverse();
        var b0_a1b = [1, -0.001098628627, 2734510407e-14, -2073370639e-15, 2093887211e-16].reverse();
        var b0_a2b = [-0.01562499995, 1430488765e-13, -6911147651e-15, 7621095161e-16, -934945152e-16].reverse();
        function bessel0(x2) {
          var a = 0, a1 = 0, a2 = 0, y = x2 * x2, xx = x2 - 0.785398164;
          if (x2 < 8) {
            a1 = _horner(b0_a1a, y);
            a2 = _horner(b0_a2a, y);
            a = a1 / a2 + W * besselj(x2, 0) * M.log(x2);
          } else {
            y = 64 / y;
            a1 = _horner(b0_a1b, y);
            a2 = _horner(b0_a2b, y);
            a = M.sqrt(W / x2) * (M.sin(xx) * a1 + M.cos(xx) * a2 * 8 / x2);
          }
          return a;
        }
        var b1_a1a = [-4900604943e3, 127527439e4, -51534381390, 7349264551e-1, -4237922726e-3, 8511.937935].reverse();
        var b1_a2a = [249958057e5, 424441966400, 3733650367, 2245904002e-2, 102042.605, 354.9632885, 1].reverse();
        var b1_a1b = [1, 183105e-8, -3516396496e-14, 2457520174e-15, -240337019e-15].reverse();
        var b1_a2b = [0.04687499995, -2002690873e-13, 8449199096e-15, -88228987e-14, 105787412e-15].reverse();
        function bessel1(x2) {
          var a = 0, a1 = 0, a2 = 0, y = x2 * x2, xx = x2 - 2.356194491;
          if (x2 < 8) {
            a1 = x2 * _horner(b1_a1a, y);
            a2 = _horner(b1_a2a, y);
            a = a1 / a2 + W * (besselj(x2, 1) * M.log(x2) - 1 / x2);
          } else {
            y = 64 / y;
            a1 = _horner(b1_a1b, y);
            a2 = _horner(b1_a2b, y);
            a = M.sqrt(W / x2) * (M.sin(xx) * a1 + M.cos(xx) * a2 * 8 / x2);
          }
          return a;
        }
        return _bessel_wrap(bessel0, bessel1, "BESSELY", 1, -1);
      })();
      var besseli = (function() {
        var b0_a = [1, 3.5156229, 3.0899424, 1.2067492, 0.2659732, 0.0360768, 45813e-7].reverse();
        var b0_b = [0.39894228, 0.01328592, 225319e-8, -157565e-8, 916281e-8, -0.02057706, 0.02635537, -0.01647633, 392377e-8].reverse();
        function bessel0(x2) {
          if (x2 <= 3.75) return _horner(b0_a, x2 * x2 / (3.75 * 3.75));
          return M.exp(M.abs(x2)) / M.sqrt(M.abs(x2)) * _horner(b0_b, 3.75 / M.abs(x2));
        }
        var b1_a = [0.5, 0.87890594, 0.51498869, 0.15084934, 0.02658733, 301532e-8, 32411e-8].reverse();
        var b1_b = [0.39894228, -0.03988024, -362018e-8, 163801e-8, -0.01031555, 0.02282967, -0.02895312, 0.01787654, -420059e-8].reverse();
        function bessel1(x2) {
          if (x2 < 3.75) return x2 * _horner(b1_a, x2 * x2 / (3.75 * 3.75));
          return (x2 < 0 ? -1 : 1) * M.exp(M.abs(x2)) / M.sqrt(M.abs(x2)) * _horner(b1_b, 3.75 / M.abs(x2));
        }
        return function besseli2(x2, n) {
          n = Math.round(n);
          if (n === 0) return bessel0(x2);
          if (n === 1) return bessel1(x2);
          if (n < 0) return NaN;
          if (M.abs(x2) === 0) return 0;
          if (x2 == Infinity) return Infinity;
          var ret = 0, j, tox = 2 / M.abs(x2), bip = 0, bi = 1, bim = 0;
          var m = 2 * M.round((n + M.round(M.sqrt(40 * n))) / 2);
          for (j = m; j > 0; j--) {
            bim = j * tox * bi + bip;
            bip = bi;
            bi = bim;
            if (M.abs(bi) > 1e10) {
              bi *= 1e-10;
              bip *= 1e-10;
              ret *= 1e-10;
            }
            if (j == n) ret = bip;
          }
          ret *= besseli2(x2, 0) / bi;
          return x2 < 0 && n % 2 ? -ret : ret;
        };
      })();
      var besselk = (function() {
        var b0_a = [-0.57721566, 0.4227842, 0.23069756, 0.0348859, 262698e-8, 1075e-7, 74e-7].reverse();
        var b0_b = [1.25331414, -0.07832358, 0.02189568, -0.01062446, 587872e-8, -25154e-7, 53208e-8].reverse();
        function bessel0(x2) {
          if (x2 <= 2) return -M.log(x2 / 2) * besseli(x2, 0) + _horner(b0_a, x2 * x2 / 4);
          return M.exp(-x2) / M.sqrt(x2) * _horner(b0_b, 2 / x2);
        }
        var b1_a = [1, 0.15443144, -0.67278579, -0.18156897, -0.01919402, -110404e-8, -4686e-8].reverse();
        var b1_b = [1.25331414, 0.23498619, -0.0365562, 0.01504268, -780353e-8, 325614e-8, -68245e-8].reverse();
        function bessel1(x2) {
          if (x2 <= 2) return M.log(x2 / 2) * besseli(x2, 1) + 1 / x2 * _horner(b1_a, x2 * x2 / 4);
          return M.exp(-x2) / M.sqrt(x2) * _horner(b1_b, 2 / x2);
        }
        return _bessel_wrap(bessel0, bessel1, "BESSELK", 2, 1);
      })();
      BESSEL2.besselj = besselj;
      BESSEL2.bessely = bessely;
      BESSEL2.besseli = besseli;
      BESSEL2.besselk = besselk;
    });
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/engineering.js
var require_engineering = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/engineering.js"(exports) {
    var error2 = require_error2();
    var jStat = require_jstat();
    var text = require_text();
    var utils = require_common();
    var bessel = require_bessel();
    function isValidBinaryNumber(number3) {
      return /^[01]{1,10}$/.test(number3);
    }
    exports.BESSELI = function(x2, n) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      if (utils.anyIsError(x2, n)) {
        return error2.value;
      }
      return bessel.besseli(x2, n);
    };
    exports.BESSELJ = function(x2, n) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      if (utils.anyIsError(x2, n)) {
        return error2.value;
      }
      return bessel.besselj(x2, n);
    };
    exports.BESSELK = function(x2, n) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      if (utils.anyIsError(x2, n)) {
        return error2.value;
      }
      return bessel.besselk(x2, n);
    };
    exports.BESSELY = function(x2, n) {
      x2 = utils.parseNumber(x2);
      n = utils.parseNumber(n);
      if (utils.anyIsError(x2, n)) {
        return error2.value;
      }
      return bessel.bessely(x2, n);
    };
    exports.BIN2DEC = function(number3) {
      if (!isValidBinaryNumber(number3)) {
        return error2.num;
      }
      var result = parseInt(number3, 2);
      var stringified = number3.toString();
      if (stringified.length === 10 && stringified.substring(0, 1) === "1") {
        return parseInt(stringified.substring(1), 2) - 512;
      } else {
        return result;
      }
    };
    exports.BIN2HEX = function(number3, places) {
      if (!isValidBinaryNumber(number3)) {
        return error2.num;
      }
      var stringified = number3.toString();
      if (stringified.length === 10 && stringified.substring(0, 1) === "1") {
        return (1099511627264 + parseInt(stringified.substring(1), 2)).toString(16);
      }
      var result = parseInt(number3, 2).toString(16);
      if (places === void 0) {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.BIN2OCT = function(number3, places) {
      if (!isValidBinaryNumber(number3)) {
        return error2.num;
      }
      var stringified = number3.toString();
      if (stringified.length === 10 && stringified.substring(0, 1) === "1") {
        return (1073741312 + parseInt(stringified.substring(1), 2)).toString(8);
      }
      var result = parseInt(number3, 2).toString(8);
      if (places === void 0) {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.BITAND = function(number1, number22) {
      number1 = utils.parseNumber(number1);
      number22 = utils.parseNumber(number22);
      if (utils.anyIsError(number1, number22)) {
        return error2.value;
      }
      if (number1 < 0 || number22 < 0) {
        return error2.num;
      }
      if (Math.floor(number1) !== number1 || Math.floor(number22) !== number22) {
        return error2.num;
      }
      if (number1 > 281474976710655 || number22 > 281474976710655) {
        return error2.num;
      }
      return number1 & number22;
    };
    exports.BITLSHIFT = function(number3, shift) {
      number3 = utils.parseNumber(number3);
      shift = utils.parseNumber(shift);
      if (utils.anyIsError(number3, shift)) {
        return error2.value;
      }
      if (number3 < 0) {
        return error2.num;
      }
      if (Math.floor(number3) !== number3) {
        return error2.num;
      }
      if (number3 > 281474976710655) {
        return error2.num;
      }
      if (Math.abs(shift) > 53) {
        return error2.num;
      }
      return shift >= 0 ? number3 << shift : number3 >> -shift;
    };
    exports.BITOR = function(number1, number22) {
      number1 = utils.parseNumber(number1);
      number22 = utils.parseNumber(number22);
      if (utils.anyIsError(number1, number22)) {
        return error2.value;
      }
      if (number1 < 0 || number22 < 0) {
        return error2.num;
      }
      if (Math.floor(number1) !== number1 || Math.floor(number22) !== number22) {
        return error2.num;
      }
      if (number1 > 281474976710655 || number22 > 281474976710655) {
        return error2.num;
      }
      return number1 | number22;
    };
    exports.BITRSHIFT = function(number3, shift) {
      number3 = utils.parseNumber(number3);
      shift = utils.parseNumber(shift);
      if (utils.anyIsError(number3, shift)) {
        return error2.value;
      }
      if (number3 < 0) {
        return error2.num;
      }
      if (Math.floor(number3) !== number3) {
        return error2.num;
      }
      if (number3 > 281474976710655) {
        return error2.num;
      }
      if (Math.abs(shift) > 53) {
        return error2.num;
      }
      return shift >= 0 ? number3 >> shift : number3 << -shift;
    };
    exports.BITXOR = function(number1, number22) {
      number1 = utils.parseNumber(number1);
      number22 = utils.parseNumber(number22);
      if (utils.anyIsError(number1, number22)) {
        return error2.value;
      }
      if (number1 < 0 || number22 < 0) {
        return error2.num;
      }
      if (Math.floor(number1) !== number1 || Math.floor(number22) !== number22) {
        return error2.num;
      }
      if (number1 > 281474976710655 || number22 > 281474976710655) {
        return error2.num;
      }
      return number1 ^ number22;
    };
    exports.COMPLEX = function(real, imaginary, suffix) {
      real = utils.parseNumber(real);
      imaginary = utils.parseNumber(imaginary);
      if (utils.anyIsError(real, imaginary)) {
        return real;
      }
      suffix = suffix === void 0 ? "i" : suffix;
      if (suffix !== "i" && suffix !== "j") {
        return error2.value;
      }
      if (real === 0 && imaginary === 0) {
        return 0;
      } else if (real === 0) {
        return imaginary === 1 ? suffix : imaginary.toString() + suffix;
      } else if (imaginary === 0) {
        return real.toString();
      } else {
        var sign = imaginary > 0 ? "+" : "";
        return real.toString() + sign + (imaginary === 1 ? suffix : imaginary.toString() + suffix);
      }
    };
    exports.CONVERT = function(number3, from_unit, to_unit) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      var units = [
        ["a.u. of action", "?", null, "action", false, false, 105457168181818e-48],
        ["a.u. of charge", "e", null, "electric_charge", false, false, 160217653141414e-33],
        ["a.u. of energy", "Eh", null, "energy", false, false, 435974417757576e-32],
        ["a.u. of length", "a?", null, "length", false, false, 529177210818182e-25],
        ["a.u. of mass", "m?", null, "mass", false, false, 910938261616162e-45],
        ["a.u. of time", "?/Eh", null, "time", false, false, 241888432650516e-31],
        ["admiralty knot", "admkn", null, "speed", false, true, 0.514773333],
        ["ampere", "A", null, "electric_current", true, false, 1],
        ["ampere per meter", "A/m", null, "magnetic_field_intensity", true, false, 1],
        ["\xE5ngstr\xF6m", "\xC5", ["ang"], "length", false, true, 1e-10],
        ["are", "ar", null, "area", false, true, 100],
        ["astronomical unit", "ua", null, "length", false, false, 149597870691667e-25],
        ["bar", "bar", null, "pressure", false, false, 1e5],
        ["barn", "b", null, "area", false, false, 1e-28],
        ["becquerel", "Bq", null, "radioactivity", true, false, 1],
        ["bit", "bit", ["b"], "information", false, true, 1],
        ["btu", "BTU", ["btu"], "energy", false, true, 1055.05585262],
        ["byte", "byte", null, "information", false, true, 8],
        ["candela", "cd", null, "luminous_intensity", true, false, 1],
        ["candela per square metre", "cd/m?", null, "luminance", true, false, 1],
        ["coulomb", "C", null, "electric_charge", true, false, 1],
        ["cubic \xE5ngstr\xF6m", "ang3", ["ang^3"], "volume", false, true, 1e-30],
        ["cubic foot", "ft3", ["ft^3"], "volume", false, true, 0.028316846592],
        ["cubic inch", "in3", ["in^3"], "volume", false, true, 16387064e-12],
        ["cubic light-year", "ly3", ["ly^3"], "volume", false, true, 846786664623715e-61],
        ["cubic metre", "m?", null, "volume", true, true, 1],
        ["cubic mile", "mi3", ["mi^3"], "volume", false, true, 416818182544058e-5],
        ["cubic nautical mile", "Nmi3", ["Nmi^3"], "volume", false, true, 6352182208],
        ["cubic Pica", "Pica3", ["Picapt3", "Pica^3", "Picapt^3"], "volume", false, true, 758660370370369e-22],
        ["cubic yard", "yd3", ["yd^3"], "volume", false, true, 0.764554857984],
        ["cup", "cup", null, "volume", false, true, 2365882365e-13],
        ["dalton", "Da", ["u"], "mass", false, false, 166053886282828e-41],
        ["day", "d", ["day"], "time", false, true, 86400],
        ["degree", "\xB0", null, "angle", false, false, 0.0174532925199433],
        ["degrees Rankine", "Rank", null, "temperature", false, true, 0.555555555555556],
        ["dyne", "dyn", ["dy"], "force", false, true, 1e-5],
        ["electronvolt", "eV", ["ev"], "energy", false, true, 1.60217656514141],
        ["ell", "ell", null, "length", false, true, 1.143],
        ["erg", "erg", ["e"], "energy", false, true, 1e-7],
        ["farad", "F", null, "electric_capacitance", true, false, 1],
        ["fluid ounce", "oz", null, "volume", false, true, 295735295625e-16],
        ["foot", "ft", null, "length", false, true, 0.3048],
        ["foot-pound", "flb", null, "energy", false, true, 1.3558179483314],
        ["gal", "Gal", null, "acceleration", false, false, 0.01],
        ["gallon", "gal", null, "volume", false, true, 0.003785411784],
        ["gauss", "G", ["ga"], "magnetic_flux_density", false, true, 1],
        ["grain", "grain", null, "mass", false, true, 647989e-10],
        ["gram", "g", null, "mass", false, true, 1e-3],
        ["gray", "Gy", null, "absorbed_dose", true, false, 1],
        ["gross registered ton", "GRT", ["regton"], "volume", false, true, 2.8316846592],
        ["hectare", "ha", null, "area", false, true, 1e4],
        ["henry", "H", null, "inductance", true, false, 1],
        ["hertz", "Hz", null, "frequency", true, false, 1],
        ["horsepower", "HP", ["h"], "power", false, true, 745.69987158227],
        ["horsepower-hour", "HPh", ["hh", "hph"], "energy", false, true, 2684519538e-3],
        ["hour", "h", ["hr"], "time", false, true, 3600],
        ["imperial gallon (U.K.)", "uk_gal", null, "volume", false, true, 454609e-8],
        ["imperial hundredweight", "lcwt", ["uk_cwt", "hweight"], "mass", false, true, 50.802345],
        ["imperial quart (U.K)", "uk_qt", null, "volume", false, true, 0.0011365225],
        ["imperial ton", "brton", ["uk_ton", "LTON"], "mass", false, true, 1016.046909],
        ["inch", "in", null, "length", false, true, 0.0254],
        ["international acre", "uk_acre", null, "area", false, true, 4046.8564224],
        ["IT calorie", "cal", null, "energy", false, true, 4.1868],
        ["joule", "J", null, "energy", true, true, 1],
        ["katal", "kat", null, "catalytic_activity", true, false, 1],
        ["kelvin", "K", ["kel"], "temperature", true, true, 1],
        ["kilogram", "kg", null, "mass", true, true, 1],
        ["knot", "kn", null, "speed", false, true, 0.514444444444444],
        ["light-year", "ly", null, "length", false, true, 9460730472580800],
        ["litre", "L", ["l", "lt"], "volume", false, true, 1e-3],
        ["lumen", "lm", null, "luminous_flux", true, false, 1],
        ["lux", "lx", null, "illuminance", true, false, 1],
        ["maxwell", "Mx", null, "magnetic_flux", false, false, 1e-18],
        ["measurement ton", "MTON", null, "volume", false, true, 1.13267386368],
        ["meter per hour", "m/h", ["m/hr"], "speed", false, true, 27777777777778e-17],
        ["meter per second", "m/s", ["m/sec"], "speed", true, true, 1],
        ["meter per second squared", "m?s??", null, "acceleration", true, false, 1],
        ["parsec", "pc", ["parsec"], "length", false, true, 30856775814671900],
        ["meter squared per second", "m?/s", null, "kinematic_viscosity", true, false, 1],
        ["metre", "m", null, "length", true, true, 1],
        ["miles per hour", "mph", null, "speed", false, true, 0.44704],
        ["millimetre of mercury", "mmHg", null, "pressure", false, false, 133.322],
        ["minute", "?", null, "angle", false, false, 290888208665722e-18],
        ["minute", "min", ["mn"], "time", false, true, 60],
        ["modern teaspoon", "tspm", null, "volume", false, true, 5e-6],
        ["mole", "mol", null, "amount_of_substance", true, false, 1],
        ["morgen", "Morgen", null, "area", false, true, 2500],
        ["n.u. of action", "?", null, "action", false, false, 105457168181818e-48],
        ["n.u. of mass", "m?", null, "mass", false, false, 910938261616162e-45],
        ["n.u. of speed", "c?", null, "speed", false, false, 299792458],
        ["n.u. of time", "?/(me?c??)", null, "time", false, false, 128808866778687e-35],
        ["nautical mile", "M", ["Nmi"], "length", false, true, 1852],
        ["newton", "N", null, "force", true, true, 1],
        ["\u0153rsted", "Oe ", null, "magnetic_field_intensity", false, false, 79.5774715459477],
        ["ohm", "\u03A9", null, "electric_resistance", true, false, 1],
        ["ounce mass", "ozm", null, "mass", false, true, 0.028349523125],
        ["pascal", "Pa", null, "pressure", true, false, 1],
        ["pascal second", "Pa?s", null, "dynamic_viscosity", true, false, 1],
        ["pferdest\xE4rke", "PS", null, "power", false, true, 735.49875],
        ["phot", "ph", null, "illuminance", false, false, 1e-4],
        ["pica (1/6 inch)", "pica", null, "length", false, true, 35277777777778e-17],
        ["pica (1/72 inch)", "Pica", ["Picapt"], "length", false, true, 0.00423333333333333],
        ["poise", "P", null, "dynamic_viscosity", false, false, 0.1],
        ["pond", "pond", null, "force", false, true, 980665e-8],
        ["pound force", "lbf", null, "force", false, true, 4.4482216152605],
        ["pound mass", "lbm", null, "mass", false, true, 0.45359237],
        ["quart", "qt", null, "volume", false, true, 946352946e-12],
        ["radian", "rad", null, "angle", true, false, 1],
        ["second", "?", null, "angle", false, false, 484813681109536e-20],
        ["second", "s", ["sec"], "time", true, true, 1],
        ["short hundredweight", "cwt", ["shweight"], "mass", false, true, 45.359237],
        ["siemens", "S", null, "electrical_conductance", true, false, 1],
        ["sievert", "Sv", null, "equivalent_dose", true, false, 1],
        ["slug", "sg", null, "mass", false, true, 14.59390294],
        ["square \xE5ngstr\xF6m", "ang2", ["ang^2"], "area", false, true, 1e-20],
        ["square foot", "ft2", ["ft^2"], "area", false, true, 0.09290304],
        ["square inch", "in2", ["in^2"], "area", false, true, 64516e-8],
        ["square light-year", "ly2", ["ly^2"], "area", false, true, 895054210748189e17],
        ["square meter", "m?", null, "area", true, true, 1],
        ["square mile", "mi2", ["mi^2"], "area", false, true, 2589988110336e-6],
        ["square nautical mile", "Nmi2", ["Nmi^2"], "area", false, true, 3429904],
        ["square Pica", "Pica2", ["Picapt2", "Pica^2", "Picapt^2"], "area", false, true, 1792111111111e-17],
        ["square yard", "yd2", ["yd^2"], "area", false, true, 0.83612736],
        ["statute mile", "mi", null, "length", false, true, 1609.344],
        ["steradian", "sr", null, "solid_angle", true, false, 1],
        ["stilb", "sb", null, "luminance", false, false, 1e-4],
        ["stokes", "St", null, "kinematic_viscosity", false, false, 1e-4],
        ["stone", "stone", null, "mass", false, true, 6.35029318],
        ["tablespoon", "tbs", null, "volume", false, true, 147868e-10],
        ["teaspoon", "tsp", null, "volume", false, true, 492892e-11],
        ["tesla", "T", null, "magnetic_flux_density", true, true, 1],
        ["thermodynamic calorie", "c", null, "energy", false, true, 4.184],
        ["ton", "ton", null, "mass", false, true, 907.18474],
        ["tonne", "t", null, "mass", false, false, 1e3],
        ["U.K. pint", "uk_pt", null, "volume", false, true, 56826125e-11],
        ["U.S. bushel", "bushel", null, "volume", false, true, 0.03523907],
        ["U.S. oil barrel", "barrel", null, "volume", false, true, 0.158987295],
        ["U.S. pint", "pt", ["us_pt"], "volume", false, true, 473176473e-12],
        ["U.S. survey mile", "survey_mi", null, "length", false, true, 1609.347219],
        ["U.S. survey/statute acre", "us_acre", null, "area", false, true, 4046.87261],
        ["volt", "V", null, "voltage", true, false, 1],
        ["watt", "W", null, "power", true, true, 1],
        ["watt-hour", "Wh", ["wh"], "energy", false, true, 3600],
        ["weber", "Wb", null, "magnetic_flux", true, false, 1],
        ["yard", "yd", null, "length", false, true, 0.9144],
        ["year", "yr", null, "time", false, true, 31557600]
      ];
      var binary_prefixes = {
        Yi: ["yobi", 80, 12089258196146292e8, "Yi", "yotta"],
        Zi: ["zebi", 70, 11805916207174113e5, "Zi", "zetta"],
        Ei: ["exbi", 60, 1152921504606847e3, "Ei", "exa"],
        Pi: ["pebi", 50, 1125899906842624, "Pi", "peta"],
        Ti: ["tebi", 40, 1099511627776, "Ti", "tera"],
        Gi: ["gibi", 30, 1073741824, "Gi", "giga"],
        Mi: ["mebi", 20, 1048576, "Mi", "mega"],
        ki: ["kibi", 10, 1024, "ki", "kilo"]
      };
      var unit_prefixes = {
        Y: ["yotta", 1e24, "Y"],
        Z: ["zetta", 1e21, "Z"],
        E: ["exa", 1e18, "E"],
        P: ["peta", 1e15, "P"],
        T: ["tera", 1e12, "T"],
        G: ["giga", 1e9, "G"],
        M: ["mega", 1e6, "M"],
        k: ["kilo", 1e3, "k"],
        h: ["hecto", 100, "h"],
        e: ["dekao", 10, "e"],
        d: ["deci", 0.1, "d"],
        c: ["centi", 0.01, "c"],
        m: ["milli", 1e-3, "m"],
        u: ["micro", 1e-6, "u"],
        n: ["nano", 1e-9, "n"],
        p: ["pico", 1e-12, "p"],
        f: ["femto", 1e-15, "f"],
        a: ["atto", 1e-18, "a"],
        z: ["zepto", 1e-21, "z"],
        y: ["yocto", 1e-24, "y"]
      };
      var from = null;
      var to = null;
      var base_from_unit = from_unit;
      var base_to_unit = to_unit;
      var from_multiplier = 1;
      var to_multiplier = 1;
      var alt;
      for (var i2 = 0; i2 < units.length; i2++) {
        alt = units[i2][2] === null ? [] : units[i2][2];
        if (units[i2][1] === base_from_unit || alt.indexOf(base_from_unit) >= 0) {
          from = units[i2];
        }
        if (units[i2][1] === base_to_unit || alt.indexOf(base_to_unit) >= 0) {
          to = units[i2];
        }
      }
      if (from === null) {
        var from_binary_prefix = binary_prefixes[from_unit.substring(0, 2)];
        var from_unit_prefix = unit_prefixes[from_unit.substring(0, 1)];
        if (from_unit.substring(0, 2) === "da") {
          from_unit_prefix = ["dekao", 10, "da"];
        }
        if (from_binary_prefix) {
          from_multiplier = from_binary_prefix[2];
          base_from_unit = from_unit.substring(2);
        } else if (from_unit_prefix) {
          from_multiplier = from_unit_prefix[1];
          base_from_unit = from_unit.substring(from_unit_prefix[2].length);
        }
        for (var j = 0; j < units.length; j++) {
          alt = units[j][2] === null ? [] : units[j][2];
          if (units[j][1] === base_from_unit || alt.indexOf(base_from_unit) >= 0) {
            from = units[j];
          }
        }
      }
      if (to === null) {
        var to_binary_prefix = binary_prefixes[to_unit.substring(0, 2)];
        var to_unit_prefix = unit_prefixes[to_unit.substring(0, 1)];
        if (to_unit.substring(0, 2) === "da") {
          to_unit_prefix = ["dekao", 10, "da"];
        }
        if (to_binary_prefix) {
          to_multiplier = to_binary_prefix[2];
          base_to_unit = to_unit.substring(2);
        } else if (to_unit_prefix) {
          to_multiplier = to_unit_prefix[1];
          base_to_unit = to_unit.substring(to_unit_prefix[2].length);
        }
        for (var k = 0; k < units.length; k++) {
          alt = units[k][2] === null ? [] : units[k][2];
          if (units[k][1] === base_to_unit || alt.indexOf(base_to_unit) >= 0) {
            to = units[k];
          }
        }
      }
      if (from === null || to === null) {
        return error2.na;
      }
      if (from[3] !== to[3]) {
        return error2.na;
      }
      return number3 * from[6] * from_multiplier / (to[6] * to_multiplier);
    };
    exports.DEC2BIN = function(number3, places) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (!/^-?[0-9]{1,3}$/.test(number3) || number3 < -512 || number3 > 511) {
        return error2.num;
      }
      if (number3 < 0) {
        return "1" + text.REPT("0", 9 - (512 + number3).toString(2).length) + (512 + number3).toString(2);
      }
      var result = parseInt(number3, 10).toString(2);
      if (typeof places === "undefined") {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.DEC2HEX = function(number3, places) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (!/^-?[0-9]{1,12}$/.test(number3) || number3 < -549755813888 || number3 > 549755813887) {
        return error2.num;
      }
      if (number3 < 0) {
        return (1099511627776 + number3).toString(16);
      }
      var result = parseInt(number3, 10).toString(16);
      if (typeof places === "undefined") {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.DEC2OCT = function(number3, places) {
      number3 = utils.parseNumber(number3);
      if (number3 instanceof Error) {
        return number3;
      }
      if (!/^-?[0-9]{1,9}$/.test(number3) || number3 < -536870912 || number3 > 536870911) {
        return error2.num;
      }
      if (number3 < 0) {
        return (1073741824 + number3).toString(8);
      }
      var result = parseInt(number3, 10).toString(8);
      if (typeof places === "undefined") {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.DELTA = function(number1, number22) {
      number22 = number22 === void 0 ? 0 : number22;
      number1 = utils.parseNumber(number1);
      number22 = utils.parseNumber(number22);
      if (utils.anyIsError(number1, number22)) {
        return error2.value;
      }
      return number1 === number22 ? 1 : 0;
    };
    exports.ERF = function(lower_bound, upper_bound) {
      upper_bound = upper_bound === void 0 ? 0 : upper_bound;
      lower_bound = utils.parseNumber(lower_bound);
      upper_bound = utils.parseNumber(upper_bound);
      if (utils.anyIsError(lower_bound, upper_bound)) {
        return error2.value;
      }
      return jStat.erf(lower_bound);
    };
    exports.ERF.PRECISE = function() {
      throw new Error("ERF.PRECISE is not implemented");
    };
    exports.ERFC = function(x2) {
      if (isNaN(x2)) {
        return error2.value;
      }
      return jStat.erfc(x2);
    };
    exports.ERFC.PRECISE = function() {
      throw new Error("ERFC.PRECISE is not implemented");
    };
    exports.GESTEP = function(number3, step) {
      step = step || 0;
      number3 = utils.parseNumber(number3);
      if (utils.anyIsError(step, number3)) {
        return number3;
      }
      return number3 >= step ? 1 : 0;
    };
    exports.HEX2BIN = function(number3, places) {
      if (!/^[0-9A-Fa-f]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var negative = number3.length === 10 && number3.substring(0, 1).toLowerCase() === "f" ? true : false;
      var decimal = negative ? parseInt(number3, 16) - 1099511627776 : parseInt(number3, 16);
      if (decimal < -512 || decimal > 511) {
        return error2.num;
      }
      if (negative) {
        return "1" + text.REPT("0", 9 - (512 + decimal).toString(2).length) + (512 + decimal).toString(2);
      }
      var result = decimal.toString(2);
      if (places === void 0) {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.HEX2DEC = function(number3) {
      if (!/^[0-9A-Fa-f]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var decimal = parseInt(number3, 16);
      return decimal >= 549755813888 ? decimal - 1099511627776 : decimal;
    };
    exports.HEX2OCT = function(number3, places) {
      if (!/^[0-9A-Fa-f]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var decimal = parseInt(number3, 16);
      if (decimal > 536870911 && decimal < 1098974756864) {
        return error2.num;
      }
      if (decimal >= 1098974756864) {
        return (decimal - 1098437885952).toString(8);
      }
      var result = decimal.toString(8);
      if (places === void 0) {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.IMABS = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      return Math.sqrt(Math.pow(x2, 2) + Math.pow(y, 2));
    };
    exports.IMAGINARY = function(inumber) {
      if (inumber === void 0 || inumber === true || inumber === false) {
        return error2.value;
      }
      if (inumber === 0 || inumber === "0") {
        return 0;
      }
      if (["i", "j"].indexOf(inumber) >= 0) {
        return 1;
      }
      inumber = inumber + "";
      inumber = inumber.replace("+i", "+1i").replace("-i", "-1i").replace("+j", "+1j").replace("-j", "-1j");
      var plus = inumber.indexOf("+");
      var minus = inumber.indexOf("-");
      if (plus === 0) {
        plus = inumber.indexOf("+", 1);
      }
      if (minus === 0) {
        minus = inumber.indexOf("-", 1);
      }
      var last = inumber.substring(inumber.length - 1, inumber.length);
      var unit = last === "i" || last === "j";
      if (plus >= 0 || minus >= 0) {
        if (!unit) {
          return error2.num;
        }
        if (plus >= 0) {
          return isNaN(inumber.substring(0, plus)) || isNaN(inumber.substring(plus + 1, inumber.length - 1)) ? error2.num : Number(inumber.substring(plus + 1, inumber.length - 1));
        } else {
          return isNaN(inumber.substring(0, minus)) || isNaN(inumber.substring(minus + 1, inumber.length - 1)) ? error2.num : -Number(inumber.substring(minus + 1, inumber.length - 1));
        }
      } else {
        if (unit) {
          return isNaN(inumber.substring(0, inumber.length - 1)) ? error2.num : inumber.substring(0, inumber.length - 1);
        } else {
          return isNaN(inumber) ? error2.num : 0;
        }
      }
    };
    exports.IMARGUMENT = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      if (x2 === 0 && y === 0) {
        return error2.div0;
      }
      if (x2 === 0 && y > 0) {
        return Math.PI / 2;
      }
      if (x2 === 0 && y < 0) {
        return -Math.PI / 2;
      }
      if (y === 0 && x2 > 0) {
        return 0;
      }
      if (y === 0 && x2 < 0) {
        return -Math.PI;
      }
      if (x2 > 0) {
        return Math.atan(y / x2);
      } else if (x2 < 0 && y >= 0) {
        return Math.atan(y / x2) + Math.PI;
      } else {
        return Math.atan(y / x2) - Math.PI;
      }
    };
    exports.IMCONJUGATE = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return y !== 0 ? exports.COMPLEX(x2, -y, unit) : inumber;
    };
    exports.IMCOS = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.cos(x2) * (Math.exp(y) + Math.exp(-y)) / 2, -Math.sin(x2) * (Math.exp(y) - Math.exp(-y)) / 2, unit);
    };
    exports.IMCOSH = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.cos(y) * (Math.exp(x2) + Math.exp(-x2)) / 2, Math.sin(y) * (Math.exp(x2) - Math.exp(-x2)) / 2, unit);
    };
    exports.IMCOT = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      return exports.IMDIV(exports.IMCOS(inumber), exports.IMSIN(inumber));
    };
    exports.IMDIV = function(inumber1, inumber2) {
      var a = exports.IMREAL(inumber1);
      var b = exports.IMAGINARY(inumber1);
      var c = exports.IMREAL(inumber2);
      var d = exports.IMAGINARY(inumber2);
      if (utils.anyIsError(a, b, c, d)) {
        return error2.value;
      }
      var unit1 = inumber1.substring(inumber1.length - 1);
      var unit2 = inumber2.substring(inumber2.length - 1);
      var unit = "i";
      if (unit1 === "j") {
        unit = "j";
      } else if (unit2 === "j") {
        unit = "j";
      }
      if (c === 0 && d === 0) {
        return error2.num;
      }
      var den = c * c + d * d;
      return exports.COMPLEX((a * c + b * d) / den, (b * c - a * d) / den, unit);
    };
    exports.IMEXP = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      var e = Math.exp(x2);
      return exports.COMPLEX(e * Math.cos(y), e * Math.sin(y), unit);
    };
    exports.IMLN = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.log(Math.sqrt(x2 * x2 + y * y)), Math.atan(y / x2), unit);
    };
    exports.IMLOG10 = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.log(Math.sqrt(x2 * x2 + y * y)) / Math.log(10), Math.atan(y / x2) / Math.log(10), unit);
    };
    exports.IMLOG2 = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.log(Math.sqrt(x2 * x2 + y * y)) / Math.log(2), Math.atan(y / x2) / Math.log(2), unit);
    };
    exports.IMPOWER = function(inumber, number3) {
      number3 = utils.parseNumber(number3);
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(number3, x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      var p = Math.pow(exports.IMABS(inumber), number3);
      var t = exports.IMARGUMENT(inumber);
      return exports.COMPLEX(p * Math.cos(number3 * t), p * Math.sin(number3 * t), unit);
    };
    exports.IMPRODUCT = function() {
      var result = arguments[0];
      if (!arguments.length) {
        return error2.value;
      }
      for (var i2 = 1; i2 < arguments.length; i2++) {
        var a = exports.IMREAL(result);
        var b = exports.IMAGINARY(result);
        var c = exports.IMREAL(arguments[i2]);
        var d = exports.IMAGINARY(arguments[i2]);
        if (utils.anyIsError(a, b, c, d)) {
          return error2.value;
        }
        result = exports.COMPLEX(a * c - b * d, a * d + b * c);
      }
      return result;
    };
    exports.IMREAL = function(inumber) {
      if (inumber === void 0 || inumber === true || inumber === false) {
        return error2.value;
      }
      if (inumber === 0 || inumber === "0") {
        return 0;
      }
      if (["i", "+i", "1i", "+1i", "-i", "-1i", "j", "+j", "1j", "+1j", "-j", "-1j"].indexOf(inumber) >= 0) {
        return 0;
      }
      inumber = inumber + "";
      var plus = inumber.indexOf("+");
      var minus = inumber.indexOf("-");
      if (plus === 0) {
        plus = inumber.indexOf("+", 1);
      }
      if (minus === 0) {
        minus = inumber.indexOf("-", 1);
      }
      var last = inumber.substring(inumber.length - 1, inumber.length);
      var unit = last === "i" || last === "j";
      if (plus >= 0 || minus >= 0) {
        if (!unit) {
          return error2.num;
        }
        if (plus >= 0) {
          return isNaN(inumber.substring(0, plus)) || isNaN(inumber.substring(plus + 1, inumber.length - 1)) ? error2.num : Number(inumber.substring(0, plus));
        } else {
          return isNaN(inumber.substring(0, minus)) || isNaN(inumber.substring(minus + 1, inumber.length - 1)) ? error2.num : Number(inumber.substring(0, minus));
        }
      } else {
        if (unit) {
          return isNaN(inumber.substring(0, inumber.length - 1)) ? error2.num : 0;
        } else {
          return isNaN(inumber) ? error2.num : inumber;
        }
      }
    };
    exports.IMSEC = function(inumber) {
      if (inumber === true || inumber === false) {
        return error2.value;
      }
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      return exports.IMDIV("1", exports.IMCOS(inumber));
    };
    exports.IMSECH = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      return exports.IMDIV("1", exports.IMCOSH(inumber));
    };
    exports.IMSIN = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.sin(x2) * (Math.exp(y) + Math.exp(-y)) / 2, Math.cos(x2) * (Math.exp(y) - Math.exp(-y)) / 2, unit);
    };
    exports.IMSINH = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      return exports.COMPLEX(Math.cos(y) * (Math.exp(x2) - Math.exp(-x2)) / 2, Math.sin(y) * (Math.exp(x2) + Math.exp(-x2)) / 2, unit);
    };
    exports.IMSQRT = function(inumber) {
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      var unit = inumber.substring(inumber.length - 1);
      unit = unit === "i" || unit === "j" ? unit : "i";
      var s = Math.sqrt(exports.IMABS(inumber));
      var t = exports.IMARGUMENT(inumber);
      return exports.COMPLEX(s * Math.cos(t / 2), s * Math.sin(t / 2), unit);
    };
    exports.IMCSC = function(inumber) {
      if (inumber === true || inumber === false) {
        return error2.value;
      }
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.num;
      }
      return exports.IMDIV("1", exports.IMSIN(inumber));
    };
    exports.IMCSCH = function(inumber) {
      if (inumber === true || inumber === false) {
        return error2.value;
      }
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.num;
      }
      return exports.IMDIV("1", exports.IMSINH(inumber));
    };
    exports.IMSUB = function(inumber1, inumber2) {
      var a = this.IMREAL(inumber1);
      var b = this.IMAGINARY(inumber1);
      var c = this.IMREAL(inumber2);
      var d = this.IMAGINARY(inumber2);
      if (utils.anyIsError(a, b, c, d)) {
        return error2.value;
      }
      var unit1 = inumber1.substring(inumber1.length - 1);
      var unit2 = inumber2.substring(inumber2.length - 1);
      var unit = "i";
      if (unit1 === "j") {
        unit = "j";
      } else if (unit2 === "j") {
        unit = "j";
      }
      return this.COMPLEX(a - c, b - d, unit);
    };
    exports.IMSUM = function() {
      if (!arguments.length) {
        return error2.value;
      }
      var args = utils.flatten(arguments);
      var result = args[0];
      for (var i2 = 1; i2 < args.length; i2++) {
        var a = this.IMREAL(result);
        var b = this.IMAGINARY(result);
        var c = this.IMREAL(args[i2]);
        var d = this.IMAGINARY(args[i2]);
        if (utils.anyIsError(a, b, c, d)) {
          return error2.value;
        }
        result = this.COMPLEX(a + c, b + d);
      }
      return result;
    };
    exports.IMTAN = function(inumber) {
      if (inumber === true || inumber === false) {
        return error2.value;
      }
      var x2 = exports.IMREAL(inumber);
      var y = exports.IMAGINARY(inumber);
      if (utils.anyIsError(x2, y)) {
        return error2.value;
      }
      return this.IMDIV(this.IMSIN(inumber), this.IMCOS(inumber));
    };
    exports.OCT2BIN = function(number3, places) {
      if (!/^[0-7]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var negative = number3.length === 10 && number3.substring(0, 1) === "7" ? true : false;
      var decimal = negative ? parseInt(number3, 8) - 1073741824 : parseInt(number3, 8);
      if (decimal < -512 || decimal > 511) {
        return error2.num;
      }
      if (negative) {
        return "1" + text.REPT("0", 9 - (512 + decimal).toString(2).length) + (512 + decimal).toString(2);
      }
      var result = decimal.toString(2);
      if (typeof places === "undefined") {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
    exports.OCT2DEC = function(number3) {
      if (!/^[0-7]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var decimal = parseInt(number3, 8);
      return decimal >= 536870912 ? decimal - 1073741824 : decimal;
    };
    exports.OCT2HEX = function(number3, places) {
      if (!/^[0-7]{1,10}$/.test(number3)) {
        return error2.num;
      }
      var decimal = parseInt(number3, 8);
      if (decimal >= 536870912) {
        return "ff" + (decimal + 3221225472).toString(16);
      }
      var result = decimal.toString(16);
      if (places === void 0) {
        return result;
      } else {
        if (isNaN(places)) {
          return error2.value;
        }
        if (places < 0) {
          return error2.num;
        }
        places = Math.floor(places);
        return places >= result.length ? text.REPT("0", places - result.length) + result : error2.num;
      }
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/date-time.js
var require_date_time = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/date-time.js"(exports) {
    var error2 = require_error2();
    var utils = require_common();
    var d1900 = new Date(Date.UTC(1900, 0, 1));
    var WEEK_STARTS = [
      void 0,
      0,
      1,
      void 0,
      void 0,
      void 0,
      void 0,
      void 0,
      void 0,
      void 0,
      void 0,
      void 0,
      1,
      2,
      3,
      4,
      5,
      6,
      0
    ];
    var WEEK_TYPES = [
      [],
      [1, 2, 3, 4, 5, 6, 7],
      [7, 1, 2, 3, 4, 5, 6],
      [6, 0, 1, 2, 3, 4, 5],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [7, 1, 2, 3, 4, 5, 6],
      [6, 7, 1, 2, 3, 4, 5],
      [5, 6, 7, 1, 2, 3, 4],
      [4, 5, 6, 7, 1, 2, 3],
      [3, 4, 5, 6, 7, 1, 2],
      [2, 3, 4, 5, 6, 7, 1],
      [1, 2, 3, 4, 5, 6, 7]
    ];
    var WEEKEND_TYPES = [
      [],
      [6, 0],
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      void 0,
      void 0,
      void 0,
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6]
    ];
    exports.DATE = function(year, month, day2) {
      var result;
      year = utils.parseNumber(year);
      month = utils.parseNumber(month);
      day2 = utils.parseNumber(day2);
      if (utils.anyIsError(year, month, day2)) {
        result = error2.value;
      } else {
        result = new Date(year, month - 1, day2);
        if (result.getFullYear() < 0) {
          result = error2.num;
        }
      }
      return result;
    };
    exports.DATEDIF = function(start_date, end_date, unit) {
      unit = unit.toUpperCase();
      start_date = utils.parseDate(start_date);
      end_date = utils.parseDate(end_date);
      var start_date_year = start_date.getFullYear();
      var start_date_month = start_date.getMonth();
      var start_date_day = start_date.getDate();
      var end_date_year = end_date.getFullYear();
      var end_date_month = end_date.getMonth();
      var end_date_day = end_date.getDate();
      var result;
      switch (unit) {
        case "Y":
          result = Math.floor(exports.YEARFRAC(start_date, end_date));
          break;
        case "D":
          result = exports.DAYS(end_date, start_date);
          break;
        case "M":
          result = end_date_month - start_date_month + 12 * (end_date_year - start_date_year);
          if (end_date_day < start_date_day) {
            result--;
          }
          break;
        case "MD":
          if (start_date_day <= end_date_day) {
            result = end_date_day - start_date_day;
          } else {
            if (end_date_month === 0) {
              start_date.setFullYear(end_date_year - 1);
              start_date.setMonth(12);
            } else {
              start_date.setFullYear(end_date_year);
              start_date.setMonth(end_date_month - 1);
            }
            result = exports.DAYS(end_date, start_date);
          }
          break;
        case "YM":
          result = end_date_month - start_date_month + 12 * (end_date_year - start_date_year);
          if (end_date_day < start_date_day) {
            result--;
          }
          result = result % 12;
          break;
        case "YD":
          if (end_date_month > start_date_month || end_date_month === start_date_month && end_date_day < start_date_day) {
            start_date.setFullYear(end_date_year);
          } else {
            start_date.setFullYear(end_date_year - 1);
          }
          result = exports.DAYS(end_date, start_date);
          break;
      }
      return result;
    };
    exports.DATEVALUE = function(date_text) {
      if (typeof date_text !== "string") {
        return error2.value;
      }
      var date2 = Date.parse(date_text);
      if (isNaN(date2)) {
        return error2.value;
      }
      return new Date(date_text);
    };
    exports.DAY = function(serial_number) {
      var date2 = utils.parseDate(serial_number);
      if (date2 instanceof Error) {
        return date2;
      }
      return date2.getDate();
    };
    function startOfDay(date2) {
      var newDate = new Date(date2);
      newDate.setHours(0, 0, 0, 0);
      return newDate;
    }
    exports.DAYS = function(end_date, start_date) {
      end_date = utils.parseDate(end_date);
      start_date = utils.parseDate(start_date);
      if (end_date instanceof Error) {
        return end_date;
      }
      if (start_date instanceof Error) {
        return start_date;
      }
      return serial(startOfDay(end_date)) - serial(startOfDay(start_date));
    };
    exports.DAYS360 = function(start_date, end_date, method) {
      method = utils.parseBool(method || "false");
      start_date = utils.parseDate(start_date);
      end_date = utils.parseDate(end_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      if (end_date instanceof Error) {
        return end_date;
      }
      if (method instanceof Error) {
        return method;
      }
      var sm = start_date.getMonth();
      var em = end_date.getMonth();
      var sd, ed;
      if (method) {
        sd = start_date.getDate() === 31 ? 30 : start_date.getDate();
        ed = end_date.getDate() === 31 ? 30 : end_date.getDate();
      } else {
        var smd = new Date(start_date.getFullYear(), sm + 1, 0).getDate();
        var emd = new Date(end_date.getFullYear(), em + 1, 0).getDate();
        sd = start_date.getDate() === smd ? 30 : start_date.getDate();
        if (end_date.getDate() === emd) {
          if (sd < 30) {
            em++;
            ed = 1;
          } else {
            ed = 30;
          }
        } else {
          ed = end_date.getDate();
        }
      }
      return 360 * (end_date.getFullYear() - start_date.getFullYear()) + 30 * (em - sm) + (ed - sd);
    };
    exports.EDATE = function(start_date, months) {
      start_date = utils.parseDate(start_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      if (isNaN(months)) {
        return error2.value;
      }
      months = parseInt(months, 10);
      start_date.setMonth(start_date.getMonth() + months);
      return start_date;
    };
    exports.EOMONTH = function(start_date, months) {
      start_date = utils.parseDate(start_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      if (isNaN(months)) {
        return error2.value;
      }
      months = parseInt(months, 10);
      return new Date(start_date.getFullYear(), start_date.getMonth() + months + 1, 0);
    };
    exports.HOUR = function(serial_number) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      return serial_number.getHours();
    };
    exports.INTERVAL = function(second) {
      if (typeof second !== "number" && typeof second !== "string") {
        return error2.value;
      } else {
        second = parseInt(second, 10);
      }
      var year = Math.floor(second / 94608e4);
      second = second % 94608e4;
      var month = Math.floor(second / 2592e3);
      second = second % 2592e3;
      var day2 = Math.floor(second / 86400);
      second = second % 86400;
      var hour2 = Math.floor(second / 3600);
      second = second % 3600;
      var min = Math.floor(second / 60);
      second = second % 60;
      var sec = second;
      year = year > 0 ? year + "Y" : "";
      month = month > 0 ? month + "M" : "";
      day2 = day2 > 0 ? day2 + "D" : "";
      hour2 = hour2 > 0 ? hour2 + "H" : "";
      min = min > 0 ? min + "M" : "";
      sec = sec > 0 ? sec + "S" : "";
      return "P" + year + month + day2 + "T" + hour2 + min + sec;
    };
    exports.ISOWEEKNUM = function(date2) {
      date2 = utils.parseDate(date2);
      if (date2 instanceof Error) {
        return date2;
      }
      date2 = startOfDay(date2);
      date2.setDate(date2.getDate() + 4 - (date2.getDay() || 7));
      var yearStart = new Date(date2.getFullYear(), 0, 1);
      return Math.ceil(((date2 - yearStart) / 864e5 + 1) / 7);
    };
    exports.MINUTE = function(serial_number) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      return serial_number.getMinutes();
    };
    exports.MONTH = function(serial_number) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      return serial_number.getMonth() + 1;
    };
    exports.NETWORKDAYS = function(start_date, end_date, holidays) {
      return this.NETWORKDAYS.INTL(start_date, end_date, 1, holidays);
    };
    exports.NETWORKDAYS.INTL = function(start_date, end_date, weekend, holidays) {
      start_date = utils.parseDate(start_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      end_date = utils.parseDate(end_date);
      if (end_date instanceof Error) {
        return end_date;
      }
      var isMask = false;
      var maskDays = [];
      var maskIndex = [1, 2, 3, 4, 5, 6, 0];
      var maskRegex = new RegExp("^[0|1]{7}$");
      if (weekend === void 0) {
        weekend = WEEKEND_TYPES[1];
      } else if (typeof weekend === "string" && maskRegex.test(weekend)) {
        isMask = true;
        weekend = weekend.split("");
        for (i2 = 0; i2 < weekend.length; i2++) {
          if (weekend[i2] === "1") {
            maskDays.push(maskIndex[i2]);
          }
        }
      } else {
        weekend = WEEKEND_TYPES[weekend];
      }
      if (!(weekend instanceof Array)) {
        return error2.value;
      }
      if (holidays === void 0) {
        holidays = [];
      } else if (!(holidays instanceof Array)) {
        holidays = [holidays];
      }
      for (var i2 = 0; i2 < holidays.length; i2++) {
        var h = utils.parseDate(holidays[i2]);
        if (h instanceof Error) {
          return h;
        }
        holidays[i2] = h;
      }
      var days = Math.round((end_date - start_date) / (1e3 * 60 * 60 * 24)) + 1;
      var total = days;
      var day2 = start_date;
      for (i2 = 0; i2 < days; i2++) {
        var d = (/* @__PURE__ */ new Date()).getTimezoneOffset() > 0 ? day2.getUTCDay() : day2.getDay();
        var dec = isMask ? maskDays.includes(d) : d === weekend[0] || d === weekend[1];
        for (var j = 0; j < holidays.length; j++) {
          var holiday = holidays[j];
          if (holiday.getDate() === day2.getDate() && holiday.getMonth() === day2.getMonth() && holiday.getFullYear() === day2.getFullYear()) {
            dec = true;
            break;
          }
        }
        if (dec) {
          total--;
        }
        day2.setDate(day2.getDate() + 1);
      }
      return total;
    };
    exports.NOW = function() {
      return /* @__PURE__ */ new Date();
    };
    exports.SECOND = function(serial_number) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      return serial_number.getSeconds();
    };
    exports.TIME = function(hour2, minute, second) {
      hour2 = utils.parseNumber(hour2);
      minute = utils.parseNumber(minute);
      second = utils.parseNumber(second);
      if (utils.anyIsError(hour2, minute, second)) {
        return error2.value;
      }
      if (hour2 < 0 || minute < 0 || second < 0) {
        return error2.num;
      }
      return (3600 * hour2 + 60 * minute + second) / 86400;
    };
    exports.TIMEVALUE = function(time_text) {
      time_text = utils.parseDate(time_text);
      if (time_text instanceof Error) {
        return time_text;
      }
      return (3600 * time_text.getHours() + 60 * time_text.getMinutes() + time_text.getSeconds()) / 86400;
    };
    exports.TODAY = function() {
      return startOfDay(/* @__PURE__ */ new Date());
    };
    exports.WEEKDAY = function(serial_number, return_type) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      if (return_type === void 0) {
        return_type = 1;
      }
      var day2 = serial_number.getDay();
      return WEEK_TYPES[return_type][day2];
    };
    exports.WEEKNUM = function(serial_number, return_type) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      if (return_type === void 0) {
        return_type = 1;
      }
      if (return_type === 21) {
        return this.ISOWEEKNUM(serial_number);
      }
      var week_start = WEEK_STARTS[return_type];
      var jan = new Date(serial_number.getFullYear(), 0, 1);
      var inc = jan.getDay() < week_start ? 1 : 0;
      jan -= Math.abs(jan.getDay() - week_start) * 24 * 60 * 60 * 1e3;
      return Math.floor((serial_number - jan) / (1e3 * 60 * 60 * 24) / 7 + 1) + inc;
    };
    exports.WORKDAY = function(start_date, days, holidays) {
      return this.WORKDAY.INTL(start_date, days, 1, holidays);
    };
    exports.WORKDAY.INTL = function(start_date, days, weekend, holidays) {
      start_date = utils.parseDate(start_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      days = utils.parseNumber(days);
      if (days instanceof Error) {
        return days;
      }
      if (days < 0) {
        return error2.num;
      }
      if (weekend === void 0) {
        weekend = WEEKEND_TYPES[1];
      } else {
        weekend = WEEKEND_TYPES[weekend];
      }
      if (!(weekend instanceof Array)) {
        return error2.value;
      }
      if (holidays === void 0) {
        holidays = [];
      } else if (!(holidays instanceof Array)) {
        holidays = [holidays];
      }
      for (var i2 = 0; i2 < holidays.length; i2++) {
        var h = utils.parseDate(holidays[i2]);
        if (h instanceof Error) {
          return h;
        }
        holidays[i2] = h;
      }
      var d = 0;
      while (d < days) {
        start_date.setDate(start_date.getDate() + 1);
        var day2 = start_date.getDay();
        if (day2 === weekend[0] || day2 === weekend[1]) {
          continue;
        }
        for (var j = 0; j < holidays.length; j++) {
          var holiday = holidays[j];
          if (holiday.getDate() === start_date.getDate() && holiday.getMonth() === start_date.getMonth() && holiday.getFullYear() === start_date.getFullYear()) {
            d--;
            break;
          }
        }
        d++;
      }
      return start_date;
    };
    exports.YEAR = function(serial_number) {
      serial_number = utils.parseDate(serial_number);
      if (serial_number instanceof Error) {
        return serial_number;
      }
      return serial_number.getFullYear();
    };
    function isLeapYear(year) {
      return new Date(year, 1, 29).getMonth() === 1;
    }
    function daysBetween(start_date, end_date) {
      return Math.ceil((end_date - start_date) / 1e3 / 60 / 60 / 24);
    }
    exports.YEARFRAC = function(start_date, end_date, basis) {
      start_date = utils.parseDate(start_date);
      if (start_date instanceof Error) {
        return start_date;
      }
      end_date = utils.parseDate(end_date);
      if (end_date instanceof Error) {
        return end_date;
      }
      basis = basis || 0;
      var sd = start_date.getDate();
      var sm = start_date.getMonth() + 1;
      var sy = start_date.getFullYear();
      var ed = end_date.getDate();
      var em = end_date.getMonth() + 1;
      var ey = end_date.getFullYear();
      switch (basis) {
        case 0:
          if (sd === 31 && ed === 31) {
            sd = 30;
            ed = 30;
          } else if (sd === 31) {
            sd = 30;
          } else if (sd === 30 && ed === 31) {
            ed = 30;
          }
          return (ed + em * 30 + ey * 360 - (sd + sm * 30 + sy * 360)) / 360;
        case 1:
          var feb29Between = function(date1, date2) {
            var year1 = date1.getFullYear();
            var mar1year1 = new Date(year1, 2, 1);
            if (isLeapYear(year1) && date1 < mar1year1 && date2 >= mar1year1) {
              return true;
            }
            var year2 = date2.getFullYear();
            var mar1year2 = new Date(year2, 2, 1);
            return isLeapYear(year2) && date2 >= mar1year2 && date1 < mar1year2;
          };
          var ylength = 365;
          if (sy === ey || sy + 1 === ey && (sm > em || sm === em && sd >= ed)) {
            if (sy === ey && isLeapYear(sy) || feb29Between(start_date, end_date) || em === 1 && ed === 29) {
              ylength = 366;
            }
            return daysBetween(start_date, end_date) / ylength;
          }
          var years = ey - sy + 1;
          var days = (new Date(ey + 1, 0, 1) - new Date(sy, 0, 1)) / 1e3 / 60 / 60 / 24;
          var average = days / years;
          return daysBetween(start_date, end_date) / average;
        case 2:
          return daysBetween(start_date, end_date) / 360;
        case 3:
          return daysBetween(start_date, end_date) / 365;
        case 4:
          return (ed + em * 30 + ey * 360 - (sd + sm * 30 + sy * 360)) / 360;
      }
    };
    function serial(date2) {
      var addOn = date2 > -22038912e5 ? 2 : 1;
      return Math.ceil((date2 - d1900) / 864e5) + addOn;
    }
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/compatibility.js
var require_compatibility = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/compatibility.js"(exports) {
    var mathTrig = require_math_trig();
    var statistical = require_statistical();
    var engineering = require_engineering();
    var dateTime = require_date_time();
    function set(fn, root) {
      if (root) {
        for (var i2 in root) {
          fn[i2] = root[i2];
        }
      }
      return fn;
    }
    exports.BETADIST = statistical.BETA.DIST;
    exports.BETAINV = statistical.BETA.INV;
    exports.BINOMDIST = statistical.BINOM.DIST;
    exports.CEILING = exports.ISOCEILING = set(mathTrig.CEILING.MATH, mathTrig.CEILING);
    exports.CEILINGMATH = mathTrig.CEILING.MATH;
    exports.CEILINGPRECISE = mathTrig.CEILING.PRECISE;
    exports.CHIDIST = statistical.CHISQ.DIST;
    exports.CHIDISTRT = statistical.CHISQ.DIST.RT;
    exports.CHIINV = statistical.CHISQ.INV;
    exports.CHIINVRT = statistical.CHISQ.INV.RT;
    exports.CHITEST = statistical.CHISQ.TEST;
    exports.CONFIDENCE = set(statistical.CONFIDENCE.NORM, statistical.CONFIDENCE);
    exports.COVAR = statistical.COVARIANCE.P;
    exports.COVARIANCEP = statistical.COVARIANCE.P;
    exports.COVARIANCES = statistical.COVARIANCE.S;
    exports.CRITBINOM = statistical.BINOM.INV;
    exports.EXPONDIST = statistical.EXPON.DIST;
    exports.ERFCPRECISE = engineering.ERFC.PRECISE;
    exports.ERFPRECISE = engineering.ERF.PRECISE;
    exports.FDIST = statistical.F.DIST;
    exports.FDISTRT = statistical.F.DIST.RT;
    exports.FINVRT = statistical.F.INV.RT;
    exports.FINV = statistical.F.INV;
    exports.FLOOR = set(mathTrig.FLOOR.MATH, mathTrig.FLOOR);
    exports.FLOORMATH = mathTrig.FLOOR.MATH;
    exports.FLOORPRECISE = mathTrig.FLOOR.PRECISE;
    exports.FTEST = statistical.F.TEST;
    exports.GAMMADIST = statistical.GAMMA.DIST;
    exports.GAMMAINV = statistical.GAMMA.INV;
    exports.GAMMALNPRECISE = statistical.GAMMALN.PRECISE;
    exports.HYPGEOMDIST = statistical.HYPGEOM.DIST;
    exports.LOGINV = statistical.LOGNORM.INV;
    exports.LOGNORMINV = statistical.LOGNORM.INV;
    exports.LOGNORMDIST = statistical.LOGNORM.DIST;
    exports.MODE = set(statistical.MODE.SNGL, statistical.MODE);
    exports.MODEMULT = statistical.MODE.MULT;
    exports.MODESNGL = statistical.MODE.SNGL;
    exports.NEGBINOMDIST = statistical.NEGBINOM.DIST;
    exports.NETWORKDAYSINTL = dateTime.NETWORKDAYS.INTL;
    exports.NORMDIST = statistical.NORM.DIST;
    exports.NORMINV = statistical.NORM.INV;
    exports.NORMSDIST = statistical.NORM.S.DIST;
    exports.NORMSINV = statistical.NORM.S.INV;
    exports.PERCENTILE = set(statistical.PERCENTILE.EXC, statistical.PERCENTILE);
    exports.PERCENTILEEXC = statistical.PERCENTILE.EXC;
    exports.PERCENTILEINC = statistical.PERCENTILE.INC;
    exports.PERCENTRANK = set(statistical.PERCENTRANK.INC, statistical.PERCENTRANK);
    exports.PERCENTRANKEXC = statistical.PERCENTRANK.EXC;
    exports.PERCENTRANKINC = statistical.PERCENTRANK.INC;
    exports.POISSON = set(statistical.POISSON.DIST, statistical.POISSON);
    exports.POISSONDIST = statistical.POISSON.DIST;
    exports.QUARTILE = set(statistical.QUARTILE.INC, statistical.QUARTILE);
    exports.QUARTILEEXC = statistical.QUARTILE.EXC;
    exports.QUARTILEINC = statistical.QUARTILE.INC;
    exports.RANK = set(statistical.RANK.EQ, statistical.RANK);
    exports.RANKAVG = statistical.RANK.AVG;
    exports.RANKEQ = statistical.RANK.EQ;
    exports.SKEWP = statistical.SKEW.P;
    exports.STDEV = set(statistical.STDEV.S, statistical.STDEV);
    exports.STDEVP = statistical.STDEV.P;
    exports.STDEVS = statistical.STDEV.S;
    exports.TDIST = statistical.T.DIST;
    exports.TDISTRT = statistical.T.DIST.RT;
    exports.TINV = statistical.T.INV;
    exports.TTEST = statistical.T.TEST;
    exports.VAR = set(statistical.VAR.S, statistical.VAR);
    exports.VARP = statistical.VAR.P;
    exports.VARS = statistical.VAR.S;
    exports.WEIBULL = set(statistical.WEIBULL.DIST, statistical.WEIBULL);
    exports.WEIBULLDIST = statistical.WEIBULL.DIST;
    exports.WORKDAYINTL = dateTime.WORKDAY.INTL;
    exports.ZTEST = statistical.Z.TEST;
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/database.js
var require_database = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/database.js"(exports) {
    var error2 = require_error2();
    var stats = require_statistical();
    var maths = require_math_trig();
    var utils = require_common();
    var evalExpression = require_criteria_eval();
    function compact(array2) {
      var result = [];
      utils.arrayEach(array2, function(value) {
        if (value) {
          result.push(value);
        }
      });
      return result;
    }
    exports.FINDFIELD = function(database, title) {
      var index = null;
      utils.arrayEach(database, function(value, i2) {
        if (value[0] === title) {
          index = i2;
          return false;
        }
      });
      if (index == null) {
        return error2.value;
      }
      return index;
    };
    function findResultIndex(database, criterias) {
      var matches = {};
      for (var i2 = 1; i2 < database[0].length; ++i2) {
        matches[i2] = true;
      }
      var maxCriteriaLength = criterias[0].length;
      for (i2 = 1; i2 < criterias.length; ++i2) {
        if (criterias[i2].length > maxCriteriaLength) {
          maxCriteriaLength = criterias[i2].length;
        }
      }
      for (var k = 1; k < database.length; ++k) {
        for (var l = 1; l < database[k].length; ++l) {
          var currentCriteriaResult = false;
          var hasMatchingCriteria = false;
          for (var j = 0; j < criterias.length; ++j) {
            var criteria = criterias[j];
            if (criteria.length < maxCriteriaLength) {
              continue;
            }
            var criteriaField = criteria[0];
            if (database[k][0] !== criteriaField) {
              continue;
            }
            hasMatchingCriteria = true;
            for (var p = 1; p < criteria.length; ++p) {
              if (!currentCriteriaResult) {
                var isWildcard = criteria[p] === void 0 || criteria[p] === "*";
                if (isWildcard) {
                  currentCriteriaResult = true;
                } else {
                  var tokenizedCriteria = evalExpression.parse(criteria[p] + "");
                  var tokens = [evalExpression.createToken(database[k][l], evalExpression.TOKEN_TYPE_LITERAL)].concat(tokenizedCriteria);
                  currentCriteriaResult = evalExpression.compute(tokens);
                }
              }
            }
          }
          if (hasMatchingCriteria) {
            matches[l] = matches[l] && currentCriteriaResult;
          }
        }
      }
      var result = [];
      for (var n = 0; n < database[0].length; ++n) {
        if (matches[n]) {
          result.push(n - 1);
        }
      }
      return result;
    }
    exports.DAVERAGE = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var sum = 0;
      utils.arrayEach(resultIndexes, function(value) {
        sum += targetFields[value];
      });
      return resultIndexes.length === 0 ? error2.div0 : sum / resultIndexes.length;
    };
    exports.DCOUNT = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      return stats.COUNT(targetValues);
    };
    exports.DCOUNTA = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      return stats.COUNTA(targetValues);
    };
    exports.DGET = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      if (resultIndexes.length === 0) {
        return error2.value;
      }
      if (resultIndexes.length > 1) {
        return error2.num;
      }
      return targetFields[resultIndexes[0]];
    };
    exports.DMAX = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var maxValue = targetFields[resultIndexes[0]];
      utils.arrayEach(resultIndexes, function(value) {
        if (maxValue < targetFields[value]) {
          maxValue = targetFields[value];
        }
      });
      return maxValue;
    };
    exports.DMIN = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var minValue = targetFields[resultIndexes[0]];
      utils.arrayEach(resultIndexes, function(value) {
        if (minValue > targetFields[value]) {
          minValue = targetFields[value];
        }
      });
      return minValue;
    };
    exports.DPRODUCT = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      targetValues = compact(targetValues);
      var result = 1;
      utils.arrayEach(targetValues, function(value) {
        result *= value;
      });
      return result;
    };
    exports.DSTDEV = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      targetValues = compact(targetValues);
      return stats.STDEV.S(targetValues);
    };
    exports.DSTDEVP = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      targetValues = compact(targetValues);
      return stats.STDEV.P(targetValues);
    };
    exports.DSUM = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      return maths.SUM(targetValues);
    };
    exports.DVAR = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      return stats.VAR.S(targetValues);
    };
    exports.DVARP = function(database, field, criteria) {
      if (isNaN(field) && typeof field !== "string") {
        return error2.value;
      }
      var resultIndexes = findResultIndex(database, criteria);
      var targetFields = [];
      if (typeof field === "string") {
        var index = exports.FINDFIELD(database, field);
        targetFields = utils.rest(database[index]);
      } else {
        targetFields = utils.rest(database[field]);
      }
      var targetValues = [];
      utils.arrayEach(resultIndexes, function(value) {
        targetValues.push(targetFields[value]);
      });
      return stats.VAR.P(targetValues);
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/logical.js
var require_logical = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/logical.js"(exports) {
    var error2 = require_error2();
    var utils = require_common();
    var information = require_information();
    exports.AND = function() {
      var args = utils.flatten(arguments);
      var result = error2.value;
      for (var i2 = 0; i2 < args.length; i2++) {
        if (args[i2] instanceof Error) {
          return args[i2];
        }
        if (args[i2] === void 0 || args[i2] === null || typeof args[i2] === "string") {
          continue;
        }
        if (result === error2.value) {
          result = true;
        }
        if (!args[i2]) {
          result = false;
        }
      }
      return result;
    };
    exports.CHOOSE = function() {
      if (arguments.length < 2) {
        return error2.na;
      }
      var index = arguments[0];
      if (index < 1 || index > 254) {
        return error2.value;
      }
      if (arguments.length < index + 1) {
        return error2.value;
      }
      return arguments[index];
    };
    exports.FALSE = function() {
      return false;
    };
    exports.IF = function(test, then_value, otherwise_value) {
      if (test instanceof Error) {
        return test;
      }
      then_value = arguments.length >= 2 ? then_value : true;
      if (then_value === void 0 || then_value === null) {
        then_value = 0;
      }
      otherwise_value = arguments.length === 3 ? otherwise_value : false;
      if (otherwise_value === void 0 || otherwise_value === null) {
        otherwise_value = 0;
      }
      return test ? then_value : otherwise_value;
    };
    exports.IFS = function() {
      for (var i2 = 0; i2 < arguments.length / 2; i2++) {
        if (arguments[i2 * 2]) {
          return arguments[i2 * 2 + 1];
        }
      }
      return error2.na;
    };
    exports.IFERROR = function(value, valueIfError) {
      if (information.ISERROR(value)) {
        return valueIfError;
      }
      return value;
    };
    exports.IFNA = function(value, value_if_na) {
      return value === error2.na ? value_if_na : value;
    };
    exports.NOT = function(logical) {
      if (typeof logical === "string") {
        return error2.value;
      }
      if (logical instanceof Error) {
        return logical;
      }
      return !logical;
    };
    exports.OR = function() {
      var args = utils.flatten(arguments);
      var result = error2.value;
      for (var i2 = 0; i2 < args.length; i2++) {
        if (args[i2] instanceof Error) {
          return args[i2];
        }
        if (args[i2] === void 0 || args[i2] === null || typeof args[i2] === "string") {
          continue;
        }
        if (result === error2.value) {
          result = false;
        }
        if (args[i2]) {
          result = true;
        }
      }
      return result;
    };
    exports.TRUE = function() {
      return true;
    };
    exports.XOR = function() {
      var args = utils.flatten(arguments);
      var result = error2.value;
      for (var i2 = 0; i2 < args.length; i2++) {
        if (args[i2] instanceof Error) {
          return args[i2];
        }
        if (args[i2] === void 0 || args[i2] === null || typeof args[i2] === "string") {
          continue;
        }
        if (result === error2.value) {
          result = 0;
        }
        if (args[i2]) {
          result++;
        }
      }
      if (result === error2.value) {
        return result;
      }
      return Math.floor(Math.abs(result)) & 1 ? true : false;
    };
    exports.SWITCH = function() {
      var result;
      if (arguments.length > 0) {
        var targetValue = arguments[0];
        var argc = arguments.length - 1;
        var switchCount = Math.floor(argc / 2);
        var switchSatisfied = false;
        var hasDefaultClause = argc % 2 !== 0;
        var defaultClause = argc % 2 === 0 ? null : arguments[arguments.length - 1];
        if (switchCount) {
          for (var index = 0; index < switchCount; index++) {
            if (targetValue === arguments[index * 2 + 1]) {
              result = arguments[index * 2 + 2];
              switchSatisfied = true;
              break;
            }
          }
        }
        if (!switchSatisfied) {
          result = hasDefaultClause ? defaultClause : error2.na;
        }
      } else {
        result = error2.value;
      }
      return result;
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/financial.js
var require_financial = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/financial.js"(exports) {
    var error2 = require_error2();
    var dateTime = require_date_time();
    var utils = require_common();
    function validDate(d) {
      return d && d.getTime && !isNaN(d.getTime());
    }
    function ensureDate(d) {
      return d instanceof Date ? d : new Date(d);
    }
    exports.ACCRINT = function(issue2, first, settlement, rate, par, frequency, basis) {
      issue2 = ensureDate(issue2);
      first = ensureDate(first);
      settlement = ensureDate(settlement);
      if (!validDate(issue2) || !validDate(first) || !validDate(settlement)) {
        return error2.value;
      }
      if (rate <= 0 || par <= 0) {
        return error2.num;
      }
      if ([1, 2, 4].indexOf(frequency) === -1) {
        return error2.num;
      }
      if ([0, 1, 2, 3, 4].indexOf(basis) === -1) {
        return error2.num;
      }
      if (settlement <= issue2) {
        return error2.num;
      }
      par = par || 0;
      basis = basis || 0;
      return par * rate * dateTime.YEARFRAC(issue2, settlement, basis);
    };
    exports.ACCRINTM = function() {
      throw new Error("ACCRINTM is not implemented");
    };
    exports.AMORDEGRC = function() {
      throw new Error("AMORDEGRC is not implemented");
    };
    exports.AMORLINC = function() {
      throw new Error("AMORLINC is not implemented");
    };
    exports.COUPDAYBS = function() {
      throw new Error("COUPDAYBS is not implemented");
    };
    exports.COUPDAYS = function() {
      throw new Error("COUPDAYS is not implemented");
    };
    exports.COUPDAYSNC = function() {
      throw new Error("COUPDAYSNC is not implemented");
    };
    exports.COUPNCD = function() {
      throw new Error("COUPNCD is not implemented");
    };
    exports.COUPNUM = function() {
      throw new Error("COUPNUM is not implemented");
    };
    exports.COUPPCD = function() {
      throw new Error("COUPPCD is not implemented");
    };
    exports.CUMIPMT = function(rate, periods, value, start, end, type) {
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      value = utils.parseNumber(value);
      if (utils.anyIsError(rate, periods, value)) {
        return error2.value;
      }
      if (rate <= 0 || periods <= 0 || value <= 0) {
        return error2.num;
      }
      if (start < 1 || end < 1 || start > end) {
        return error2.num;
      }
      if (type !== 0 && type !== 1) {
        return error2.num;
      }
      var payment = exports.PMT(rate, periods, value, 0, type);
      var interest = 0;
      if (start === 1) {
        if (type === 0) {
          interest = -value;
        }
        start++;
      }
      for (var i2 = start; i2 <= end; i2++) {
        if (type === 1) {
          interest += exports.FV(rate, i2 - 2, payment, value, 1) - payment;
        } else {
          interest += exports.FV(rate, i2 - 1, payment, value, 0);
        }
      }
      interest *= rate;
      return interest;
    };
    exports.CUMPRINC = function(rate, periods, value, start, end, type) {
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      value = utils.parseNumber(value);
      if (utils.anyIsError(rate, periods, value)) {
        return error2.value;
      }
      if (rate <= 0 || periods <= 0 || value <= 0) {
        return error2.num;
      }
      if (start < 1 || end < 1 || start > end) {
        return error2.num;
      }
      if (type !== 0 && type !== 1) {
        return error2.num;
      }
      var payment = exports.PMT(rate, periods, value, 0, type);
      var principal = 0;
      if (start === 1) {
        if (type === 0) {
          principal = payment + value * rate;
        } else {
          principal = payment;
        }
        start++;
      }
      for (var i2 = start; i2 <= end; i2++) {
        if (type > 0) {
          principal += payment - (exports.FV(rate, i2 - 2, payment, value, 1) - payment) * rate;
        } else {
          principal += payment - exports.FV(rate, i2 - 1, payment, value, 0) * rate;
        }
      }
      return principal;
    };
    exports.DB = function(cost, salvage, life, period, month) {
      month = month === void 0 ? 12 : month;
      cost = utils.parseNumber(cost);
      salvage = utils.parseNumber(salvage);
      life = utils.parseNumber(life);
      period = utils.parseNumber(period);
      month = utils.parseNumber(month);
      if (utils.anyIsError(cost, salvage, life, period, month)) {
        return error2.value;
      }
      if (cost < 0 || salvage < 0 || life < 0 || period < 0) {
        return error2.num;
      }
      if ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].indexOf(month) === -1) {
        return error2.num;
      }
      if (period > life) {
        return error2.num;
      }
      if (salvage >= cost) {
        return 0;
      }
      var rate = (1 - Math.pow(salvage / cost, 1 / life)).toFixed(3);
      var initial = cost * rate * month / 12;
      var total = initial;
      var current = 0;
      var ceiling = period === life ? life - 1 : period;
      for (var i2 = 2; i2 <= ceiling; i2++) {
        current = (cost - total) * rate;
        total += current;
      }
      if (period === 1) {
        return initial;
      } else if (period === life) {
        return (cost - total) * rate;
      } else {
        return current;
      }
    };
    exports.DDB = function(cost, salvage, life, period, factor) {
      factor = factor === void 0 ? 2 : factor;
      cost = utils.parseNumber(cost);
      salvage = utils.parseNumber(salvage);
      life = utils.parseNumber(life);
      period = utils.parseNumber(period);
      factor = utils.parseNumber(factor);
      if (utils.anyIsError(cost, salvage, life, period, factor)) {
        return error2.value;
      }
      if (cost < 0 || salvage < 0 || life < 0 || period < 0 || factor <= 0) {
        return error2.num;
      }
      if (period > life) {
        return error2.num;
      }
      if (salvage >= cost) {
        return 0;
      }
      var total = 0;
      var current = 0;
      for (var i2 = 1; i2 <= period; i2++) {
        current = Math.min((cost - total) * (factor / life), cost - salvage - total);
        total += current;
      }
      return current;
    };
    exports.DISC = function() {
      throw new Error("DISC is not implemented");
    };
    exports.DOLLARDE = function(dollar, fraction) {
      dollar = utils.parseNumber(dollar);
      fraction = utils.parseNumber(fraction);
      if (utils.anyIsError(dollar, fraction)) {
        return error2.value;
      }
      if (fraction < 0) {
        return error2.num;
      }
      if (fraction >= 0 && fraction < 1) {
        return error2.div0;
      }
      fraction = parseInt(fraction, 10);
      var result = parseInt(dollar, 10);
      result += dollar % 1 * Math.pow(10, Math.ceil(Math.log(fraction) / Math.LN10)) / fraction;
      var power = Math.pow(10, Math.ceil(Math.log(fraction) / Math.LN2) + 1);
      result = Math.round(result * power) / power;
      return result;
    };
    exports.DOLLARFR = function(dollar, fraction) {
      dollar = utils.parseNumber(dollar);
      fraction = utils.parseNumber(fraction);
      if (utils.anyIsError(dollar, fraction)) {
        return error2.value;
      }
      if (fraction < 0) {
        return error2.num;
      }
      if (fraction >= 0 && fraction < 1) {
        return error2.div0;
      }
      fraction = parseInt(fraction, 10);
      var result = parseInt(dollar, 10);
      result += dollar % 1 * Math.pow(10, -Math.ceil(Math.log(fraction) / Math.LN10)) * fraction;
      return result;
    };
    exports.DURATION = function() {
      throw new Error("DURATION is not implemented");
    };
    exports.EFFECT = function(rate, periods) {
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      if (utils.anyIsError(rate, periods)) {
        return error2.value;
      }
      if (rate <= 0 || periods < 1) {
        return error2.num;
      }
      periods = parseInt(periods, 10);
      return Math.pow(1 + rate / periods, periods) - 1;
    };
    exports.FV = function(rate, periods, payment, value, type) {
      value = value || 0;
      type = type || 0;
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      payment = utils.parseNumber(payment);
      value = utils.parseNumber(value);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, periods, payment, value, type)) {
        return error2.value;
      }
      var result;
      if (rate === 0) {
        result = value + payment * periods;
      } else {
        var term = Math.pow(1 + rate, periods);
        if (type === 1) {
          result = value * term + payment * (1 + rate) * (term - 1) / rate;
        } else {
          result = value * term + payment * (term - 1) / rate;
        }
      }
      return -result;
    };
    exports.FVSCHEDULE = function(principal, schedule) {
      principal = utils.parseNumber(principal);
      schedule = utils.parseNumberArray(utils.flatten(schedule));
      if (utils.anyIsError(principal, schedule)) {
        return error2.value;
      }
      var n = schedule.length;
      var future = principal;
      for (var i2 = 0; i2 < n; i2++) {
        future *= 1 + schedule[i2];
      }
      return future;
    };
    exports.INTRATE = function() {
      throw new Error("INTRATE is not implemented");
    };
    exports.IPMT = function(rate, period, periods, present, future, type) {
      future = future || 0;
      type = type || 0;
      rate = utils.parseNumber(rate);
      period = utils.parseNumber(period);
      periods = utils.parseNumber(periods);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, period, periods, present, future, type)) {
        return error2.value;
      }
      var payment = exports.PMT(rate, periods, present, future, type);
      var interest;
      if (period === 1) {
        if (type === 1) {
          interest = 0;
        } else {
          interest = -present;
        }
      } else {
        if (type === 1) {
          interest = exports.FV(rate, period - 2, payment, present, 1) - payment;
        } else {
          interest = exports.FV(rate, period - 1, payment, present, 0);
        }
      }
      return interest * rate;
    };
    exports.IRR = function(values, guess) {
      guess = guess || 0;
      values = utils.parseNumberArray(utils.flatten(values));
      guess = utils.parseNumber(guess);
      if (utils.anyIsError(values, guess)) {
        return error2.value;
      }
      var irrResult = function(values2, dates2, rate) {
        var r = rate + 1;
        var result = values2[0];
        for (var i3 = 1; i3 < values2.length; i3++) {
          result += values2[i3] / Math.pow(r, (dates2[i3] - dates2[0]) / 365);
        }
        return result;
      };
      var irrResultDeriv = function(values2, dates2, rate) {
        var r = rate + 1;
        var result = 0;
        for (var i3 = 1; i3 < values2.length; i3++) {
          var frac = (dates2[i3] - dates2[0]) / 365;
          result -= frac * values2[i3] / Math.pow(r, frac + 1);
        }
        return result;
      };
      var dates = [];
      var positive = false;
      var negative = false;
      for (var i2 = 0; i2 < values.length; i2++) {
        dates[i2] = i2 === 0 ? 0 : dates[i2 - 1] + 365;
        if (values[i2] > 0) {
          positive = true;
        }
        if (values[i2] < 0) {
          negative = true;
        }
      }
      if (!positive || !negative) {
        return error2.num;
      }
      guess = guess === void 0 ? 0.1 : guess;
      var resultRate = guess;
      var epsMax = 1e-10;
      var newRate, epsRate, resultValue;
      var contLoop = true;
      do {
        resultValue = irrResult(values, dates, resultRate);
        newRate = resultRate - resultValue / irrResultDeriv(values, dates, resultRate);
        epsRate = Math.abs(newRate - resultRate);
        resultRate = newRate;
        contLoop = epsRate > epsMax && Math.abs(resultValue) > epsMax;
      } while (contLoop);
      return resultRate;
    };
    exports.ISPMT = function(rate, period, periods, value) {
      rate = utils.parseNumber(rate);
      period = utils.parseNumber(period);
      periods = utils.parseNumber(periods);
      value = utils.parseNumber(value);
      if (utils.anyIsError(rate, period, periods, value)) {
        return error2.value;
      }
      return value * rate * (period / periods - 1);
    };
    exports.MDURATION = function() {
      throw new Error("MDURATION is not implemented");
    };
    exports.MIRR = function(values, finance_rate, reinvest_rate) {
      values = utils.parseNumberArray(utils.flatten(values));
      finance_rate = utils.parseNumber(finance_rate);
      reinvest_rate = utils.parseNumber(reinvest_rate);
      if (utils.anyIsError(values, finance_rate, reinvest_rate)) {
        return error2.value;
      }
      var n = values.length;
      var payments = [];
      var incomes = [];
      for (var i2 = 0; i2 < n; i2++) {
        if (values[i2] < 0) {
          payments.push(values[i2]);
        } else {
          incomes.push(values[i2]);
        }
      }
      var num = -exports.NPV(reinvest_rate, incomes) * Math.pow(1 + reinvest_rate, n - 1);
      var den = exports.NPV(finance_rate, payments) * (1 + finance_rate);
      return Math.pow(num / den, 1 / (n - 1)) - 1;
    };
    exports.NOMINAL = function(rate, periods) {
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      if (utils.anyIsError(rate, periods)) {
        return error2.value;
      }
      if (rate <= 0 || periods < 1) {
        return error2.num;
      }
      periods = parseInt(periods, 10);
      return (Math.pow(rate + 1, 1 / periods) - 1) * periods;
    };
    exports.NPER = function(rate, payment, present, future, type) {
      type = type === void 0 ? 0 : type;
      future = future === void 0 ? 0 : future;
      rate = utils.parseNumber(rate);
      payment = utils.parseNumber(payment);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, payment, present, future, type)) {
        return error2.value;
      }
      if (rate === 0) {
        return -(present + future) / payment;
      } else {
        var num = payment * (1 + rate * type) - future * rate;
        var den = present * rate + payment * (1 + rate * type);
        return Math.log(num / den) / Math.log(1 + rate);
      }
    };
    exports.NPV = function() {
      var args = utils.parseNumberArray(utils.flatten(arguments));
      if (args instanceof Error) {
        return args;
      }
      var rate = args[0];
      var value = 0;
      for (var j = 1; j < args.length; j++) {
        value += args[j] / Math.pow(1 + rate, j);
      }
      return value;
    };
    exports.ODDFPRICE = function() {
      throw new Error("ODDFPRICE is not implemented");
    };
    exports.ODDFYIELD = function() {
      throw new Error("ODDFYIELD is not implemented");
    };
    exports.ODDLPRICE = function() {
      throw new Error("ODDLPRICE is not implemented");
    };
    exports.ODDLYIELD = function() {
      throw new Error("ODDLYIELD is not implemented");
    };
    exports.PDURATION = function(rate, present, future) {
      rate = utils.parseNumber(rate);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      if (utils.anyIsError(rate, present, future)) {
        return error2.value;
      }
      if (rate <= 0) {
        return error2.num;
      }
      return (Math.log(future) - Math.log(present)) / Math.log(1 + rate);
    };
    exports.PMT = function(rate, periods, present, future, type) {
      future = future || 0;
      type = type || 0;
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, periods, present, future, type)) {
        return error2.value;
      }
      var result;
      if (rate === 0) {
        result = (present + future) / periods;
      } else {
        var term = Math.pow(1 + rate, periods);
        if (type === 1) {
          result = (future * rate / (term - 1) + present * rate / (1 - 1 / term)) / (1 + rate);
        } else {
          result = future * rate / (term - 1) + present * rate / (1 - 1 / term);
        }
      }
      return -result;
    };
    exports.PPMT = function(rate, period, periods, present, future, type) {
      future = future || 0;
      type = type || 0;
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, periods, present, future, type)) {
        return error2.value;
      }
      return exports.PMT(rate, periods, present, future, type) - exports.IPMT(rate, period, periods, present, future, type);
    };
    exports.PRICE = function() {
      throw new Error("PRICE is not implemented");
    };
    exports.PRICEDISC = function() {
      throw new Error("PRICEDISC is not implemented");
    };
    exports.PRICEMAT = function() {
      throw new Error("PRICEMAT is not implemented");
    };
    exports.PV = function(rate, periods, payment, future, type) {
      future = future || 0;
      type = type || 0;
      rate = utils.parseNumber(rate);
      periods = utils.parseNumber(periods);
      payment = utils.parseNumber(payment);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      if (utils.anyIsError(rate, periods, payment, future, type)) {
        return error2.value;
      }
      if (rate === 0) {
        return -payment * periods - future;
      } else {
        return ((1 - Math.pow(1 + rate, periods)) / rate * payment * (1 + rate * type) - future) / Math.pow(1 + rate, periods);
      }
    };
    exports.RATE = function(periods, payment, present, future, type, guess) {
      guess = guess === void 0 ? 0.01 : guess;
      future = future === void 0 ? 0 : future;
      type = type === void 0 ? 0 : type;
      periods = utils.parseNumber(periods);
      payment = utils.parseNumber(payment);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      type = utils.parseNumber(type);
      guess = utils.parseNumber(guess);
      if (utils.anyIsError(periods, payment, present, future, type, guess)) {
        return error2.value;
      }
      var epsMax = 1e-10;
      var iterMax = 20;
      var rate = guess;
      type = type ? 1 : 0;
      for (var i2 = 0; i2 < iterMax; i2++) {
        if (rate <= -1) {
          return error2.num;
        }
        var y, f;
        if (Math.abs(rate) < epsMax) {
          y = present * (1 + periods * rate) + payment * (1 + rate * type) * periods + future;
        } else {
          f = Math.pow(1 + rate, periods);
          y = present * f + payment * (1 / rate + type) * (f - 1) + future;
        }
        if (Math.abs(y) < epsMax) {
          return rate;
        }
        var dy;
        if (Math.abs(rate) < epsMax) {
          dy = present * periods + payment * type * periods;
        } else {
          f = Math.pow(1 + rate, periods);
          var df = periods * Math.pow(1 + rate, periods - 1);
          dy = present * df + payment * (1 / rate + type) * df + payment * (-1 / (rate * rate)) * (f - 1);
        }
        rate -= y / dy;
      }
      return rate;
    };
    exports.RECEIVED = function() {
      throw new Error("RECEIVED is not implemented");
    };
    exports.RRI = function(periods, present, future) {
      periods = utils.parseNumber(periods);
      present = utils.parseNumber(present);
      future = utils.parseNumber(future);
      if (utils.anyIsError(periods, present, future)) {
        return error2.value;
      }
      if (periods === 0 || present === 0) {
        return error2.num;
      }
      return Math.pow(future / present, 1 / periods) - 1;
    };
    exports.SLN = function(cost, salvage, life) {
      cost = utils.parseNumber(cost);
      salvage = utils.parseNumber(salvage);
      life = utils.parseNumber(life);
      if (utils.anyIsError(cost, salvage, life)) {
        return error2.value;
      }
      if (life === 0) {
        return error2.num;
      }
      return (cost - salvage) / life;
    };
    exports.SYD = function(cost, salvage, life, period) {
      cost = utils.parseNumber(cost);
      salvage = utils.parseNumber(salvage);
      life = utils.parseNumber(life);
      period = utils.parseNumber(period);
      if (utils.anyIsError(cost, salvage, life, period)) {
        return error2.value;
      }
      if (life === 0) {
        return error2.num;
      }
      if (period < 1 || period > life) {
        return error2.num;
      }
      period = parseInt(period, 10);
      return (cost - salvage) * (life - period + 1) * 2 / (life * (life + 1));
    };
    exports.TBILLEQ = function(settlement, maturity, discount) {
      settlement = utils.parseDate(settlement);
      maturity = utils.parseDate(maturity);
      discount = utils.parseNumber(discount);
      if (utils.anyIsError(settlement, maturity, discount)) {
        return error2.value;
      }
      if (discount <= 0) {
        return error2.num;
      }
      if (settlement > maturity) {
        return error2.num;
      }
      if (maturity - settlement > 365 * 24 * 60 * 60 * 1e3) {
        return error2.num;
      }
      return 365 * discount / (360 - discount * dateTime.DAYS360(settlement, maturity, false));
    };
    exports.TBILLPRICE = function(settlement, maturity, discount) {
      settlement = utils.parseDate(settlement);
      maturity = utils.parseDate(maturity);
      discount = utils.parseNumber(discount);
      if (utils.anyIsError(settlement, maturity, discount)) {
        return error2.value;
      }
      if (discount <= 0) {
        return error2.num;
      }
      if (settlement > maturity) {
        return error2.num;
      }
      if (maturity - settlement > 365 * 24 * 60 * 60 * 1e3) {
        return error2.num;
      }
      return 100 * (1 - discount * dateTime.DAYS360(settlement, maturity, false) / 360);
    };
    exports.TBILLYIELD = function(settlement, maturity, price) {
      settlement = utils.parseDate(settlement);
      maturity = utils.parseDate(maturity);
      price = utils.parseNumber(price);
      if (utils.anyIsError(settlement, maturity, price)) {
        return error2.value;
      }
      if (price <= 0) {
        return error2.num;
      }
      if (settlement > maturity) {
        return error2.num;
      }
      if (maturity - settlement > 365 * 24 * 60 * 60 * 1e3) {
        return error2.num;
      }
      return (100 - price) * 360 / (price * dateTime.DAYS360(settlement, maturity, false));
    };
    exports.VDB = function() {
      throw new Error("VDB is not implemented");
    };
    exports.XIRR = function(values, dates, guess) {
      values = utils.parseNumberArray(utils.flatten(values));
      dates = utils.parseDateArray(utils.flatten(dates));
      guess = utils.parseNumber(guess);
      if (utils.anyIsError(values, dates, guess)) {
        return error2.value;
      }
      var irrResult = function(values2, dates2, rate) {
        var r = rate + 1;
        var result = values2[0];
        for (var i3 = 1; i3 < values2.length; i3++) {
          result += values2[i3] / Math.pow(r, dateTime.DAYS(dates2[i3], dates2[0]) / 365);
        }
        return result;
      };
      var irrResultDeriv = function(values2, dates2, rate) {
        var r = rate + 1;
        var result = 0;
        for (var i3 = 1; i3 < values2.length; i3++) {
          var frac = dateTime.DAYS(dates2[i3], dates2[0]) / 365;
          result -= frac * values2[i3] / Math.pow(r, frac + 1);
        }
        return result;
      };
      var positive = false;
      var negative = false;
      for (var i2 = 0; i2 < values.length; i2++) {
        if (values[i2] > 0) {
          positive = true;
        }
        if (values[i2] < 0) {
          negative = true;
        }
      }
      if (!positive || !negative) {
        return error2.num;
      }
      guess = guess || 0.1;
      var resultRate = guess;
      var epsMax = 1e-10;
      var newRate, epsRate, resultValue;
      var contLoop = true;
      do {
        resultValue = irrResult(values, dates, resultRate);
        newRate = resultRate - resultValue / irrResultDeriv(values, dates, resultRate);
        epsRate = Math.abs(newRate - resultRate);
        resultRate = newRate;
        contLoop = epsRate > epsMax && Math.abs(resultValue) > epsMax;
      } while (contLoop);
      return resultRate;
    };
    exports.XNPV = function(rate, values, dates) {
      rate = utils.parseNumber(rate);
      values = utils.parseNumberArray(utils.flatten(values));
      dates = utils.parseDateArray(utils.flatten(dates));
      if (utils.anyIsError(rate, values, dates)) {
        return error2.value;
      }
      var result = 0;
      for (var i2 = 0; i2 < values.length; i2++) {
        result += values[i2] / Math.pow(1 + rate, dateTime.DAYS(dates[i2], dates[0]) / 365);
      }
      return result;
    };
    exports.YIELD = function() {
      throw new Error("YIELD is not implemented");
    };
    exports.YIELDDISC = function() {
      throw new Error("YIELDDISC is not implemented");
    };
    exports.YIELDMAT = function() {
      throw new Error("YIELDMAT is not implemented");
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/lookup-reference.js
var require_lookup_reference = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/lib/lookup-reference.js"(exports) {
    var error2 = require_error2();
    var utils = require_common();
    exports.MATCH = function(lookupValue, lookupArray, matchType) {
      if (!lookupValue && !lookupArray) {
        return error2.na;
      }
      if (arguments.length === 2) {
        matchType = 1;
      }
      if (!(lookupArray instanceof Array)) {
        return error2.na;
      }
      lookupArray = utils.flatten(lookupArray);
      if (matchType !== -1 && matchType !== 0 && matchType !== 1) {
        return error2.na;
      }
      var index;
      var indexValue;
      for (var idx = 0; idx < lookupArray.length; idx++) {
        if (matchType === 1) {
          if (lookupArray[idx] === lookupValue) {
            return idx + 1;
          } else if (lookupArray[idx] < lookupValue) {
            if (!indexValue) {
              index = idx + 1;
              indexValue = lookupArray[idx];
            } else if (lookupArray[idx] > indexValue) {
              index = idx + 1;
              indexValue = lookupArray[idx];
            }
          }
        } else if (matchType === 0) {
          if (typeof lookupValue === "string") {
            lookupValue = lookupValue.replace(/\?/g, ".");
            if (lookupArray[idx].toLowerCase().match(lookupValue.toLowerCase())) {
              return idx + 1;
            }
          } else {
            if (lookupArray[idx] === lookupValue) {
              return idx + 1;
            }
          }
        } else if (matchType === -1) {
          if (lookupArray[idx] === lookupValue) {
            return idx + 1;
          } else if (lookupArray[idx] > lookupValue) {
            if (!indexValue) {
              index = idx + 1;
              indexValue = lookupArray[idx];
            } else if (lookupArray[idx] < indexValue) {
              index = idx + 1;
              indexValue = lookupArray[idx];
            }
          }
        }
      }
      return index ? index : error2.na;
    };
    exports.VLOOKUP = function(needle, table, index, rangeLookup) {
      if (!table || !index) {
        return error2.na;
      }
      rangeLookup = !(rangeLookup === 0 || rangeLookup === false);
      var result = error2.na;
      var isNumberLookup = typeof needle === "number";
      var exactMatchOnly = false;
      for (var i2 = 0; i2 < table.length; i2++) {
        var row = table[i2];
        if (row[0] === needle) {
          result = index < row.length + 1 ? row[index - 1] : error2.ref;
          break;
        } else if (!exactMatchOnly && (isNumberLookup && rangeLookup && row[0] <= needle || rangeLookup && typeof row[0] === "string" && row[0].localeCompare(needle) < 0)) {
          result = index < row.length + 1 ? row[index - 1] : error2.ref;
        }
        if (isNumberLookup && row[0] > needle) {
          exactMatchOnly = true;
        }
      }
      return result;
    };
    exports.HLOOKUP = function(needle, table, index, rangeLookup) {
      return exports.VLOOKUP(needle, utils.transpose(table), index, rangeLookup);
    };
    exports.LOOKUP = function(searchCriterion, array2, resultArray) {
      array2 = utils.flatten(array2);
      resultArray = utils.flatten(resultArray);
      var isNumberLookup = typeof searchCriterion === "number";
      var result = error2.na;
      for (var i2 = 0; i2 < array2.length; i2++) {
        if (array2[i2] === searchCriterion) {
          return resultArray[i2];
        } else if (isNumberLookup && array2[i2] <= searchCriterion || typeof array2[i2] === "string" && array2[i2].localeCompare(searchCriterion) < 0) {
          result = resultArray[i2];
        } else if (isNumberLookup && array2[i2] > searchCriterion) {
          return result;
        }
      }
      return result;
    };
    exports.INDEX = function(cellRange, rowNumber, columnNumber) {
      var someError = utils.anyError(cellRange, rowNumber, columnNumber);
      if (someError) {
        return someError;
      }
      if (!Array.isArray(cellRange)) {
        return error2.value;
      }
      var isOneDimensionRange = cellRange.length > 0 && !Array.isArray(cellRange[0]);
      if (isOneDimensionRange && !columnNumber) {
        columnNumber = rowNumber;
        rowNumber = 1;
      } else {
        columnNumber = columnNumber ? columnNumber : 1;
        rowNumber = rowNumber ? rowNumber : 1;
      }
      if (columnNumber < 0 || rowNumber < 0) {
        return error2.value;
      }
      if (isOneDimensionRange && rowNumber === 1 && columnNumber <= cellRange.length) {
        return cellRange[columnNumber - 1];
      } else if (rowNumber <= cellRange.length && columnNumber <= cellRange[rowNumber - 1].length) {
        return cellRange[rowNumber - 1][columnNumber - 1];
      }
      return error2.ref;
    };
  }
});

// ../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/index.js
var require_formulajs = __commonJS({
  "../../../../node_modules/.pnpm/@formulajs+formulajs@2.9.3/node_modules/@formulajs/formulajs/index.js"(exports) {
    var categories = [
      require_compatibility(),
      require_database(),
      require_engineering(),
      require_logical(),
      require_math_trig(),
      require_text(),
      require_date_time(),
      require_financial(),
      require_information(),
      require_lookup_reference(),
      require_statistical(),
      require_miscellaneous()
    ];
    for (c in categories) {
      category = categories[c];
      for (f in category) {
        exports[f] = exports[f] || category[f];
      }
    }
    var category;
    var f;
    var c;
    exports.utils = {
      errors: require_error2()
    };
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/supported-formulas.js
var require_supported_formulas = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/supported-formulas.js"(exports) {
    "use strict";
    function _typeof6(obj) {
      "@babel/helpers - typeof";
      return _typeof6 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(obj2) {
        return typeof obj2;
      } : function(obj2) {
        return obj2 && "function" == typeof Symbol && obj2.constructor === Symbol && obj2 !== Symbol.prototype ? "symbol" : typeof obj2;
      }, _typeof6(obj);
    }
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports["default"] = void 0;
    var formulajs = _interopRequireWildcard(require_formulajs());
    function _getRequireWildcardCache(nodeInterop) {
      if (typeof WeakMap !== "function") return null;
      var cacheBabelInterop = /* @__PURE__ */ new WeakMap();
      var cacheNodeInterop = /* @__PURE__ */ new WeakMap();
      return (_getRequireWildcardCache = function _getRequireWildcardCache2(nodeInterop2) {
        return nodeInterop2 ? cacheNodeInterop : cacheBabelInterop;
      })(nodeInterop);
    }
    function _interopRequireWildcard(obj, nodeInterop) {
      if (!nodeInterop && obj && obj.__esModule) {
        return obj;
      }
      if (obj === null || _typeof6(obj) !== "object" && typeof obj !== "function") {
        return { "default": obj };
      }
      var cache = _getRequireWildcardCache(nodeInterop);
      if (cache && cache.has(obj)) {
        return cache.get(obj);
      }
      var newObj = {};
      var hasPropertyDescriptor = Object.defineProperty && Object.getOwnPropertyDescriptor;
      for (var key in obj) {
        if (key !== "default" && Object.prototype.hasOwnProperty.call(obj, key)) {
          var desc = hasPropertyDescriptor ? Object.getOwnPropertyDescriptor(obj, key) : null;
          if (desc && (desc.get || desc.set)) {
            Object.defineProperty(newObj, key, desc);
          } else {
            newObj[key] = obj[key];
          }
        }
      }
      newObj["default"] = obj;
      if (cache) {
        cache.set(obj, newObj);
      }
      return newObj;
    }
    var SUPPORTED_FORMULAS = Object.keys(formulajs);
    var _default2 = SUPPORTED_FORMULAS;
    exports["default"] = _default2;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/formula-function.js
var require_formula_function = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/formula-function.js"(exports) {
    "use strict";
    function _typeof6(obj) {
      "@babel/helpers - typeof";
      return _typeof6 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(obj2) {
        return typeof obj2;
      } : function(obj2) {
        return obj2 && "function" == typeof Symbol && obj2.constructor === Symbol && obj2 !== Symbol.prototype ? "symbol" : typeof obj2;
      }, _typeof6(obj);
    }
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var formulajs = _interopRequireWildcard(require_formulajs());
    var _supportedFormulas = _interopRequireDefault(require_supported_formulas());
    var _error = require_error();
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    function _getRequireWildcardCache(nodeInterop) {
      if (typeof WeakMap !== "function") return null;
      var cacheBabelInterop = /* @__PURE__ */ new WeakMap();
      var cacheNodeInterop = /* @__PURE__ */ new WeakMap();
      return (_getRequireWildcardCache = function _getRequireWildcardCache2(nodeInterop2) {
        return nodeInterop2 ? cacheNodeInterop : cacheBabelInterop;
      })(nodeInterop);
    }
    function _interopRequireWildcard(obj, nodeInterop) {
      if (!nodeInterop && obj && obj.__esModule) {
        return obj;
      }
      if (obj === null || _typeof6(obj) !== "object" && typeof obj !== "function") {
        return { "default": obj };
      }
      var cache = _getRequireWildcardCache(nodeInterop);
      if (cache && cache.has(obj)) {
        return cache.get(obj);
      }
      var newObj = {};
      var hasPropertyDescriptor = Object.defineProperty && Object.getOwnPropertyDescriptor;
      for (var key in obj) {
        if (key !== "default" && Object.prototype.hasOwnProperty.call(obj, key)) {
          var desc = hasPropertyDescriptor ? Object.getOwnPropertyDescriptor(obj, key) : null;
          if (desc && (desc.get || desc.set)) {
            Object.defineProperty(newObj, key, desc);
          } else {
            newObj[key] = obj[key];
          }
        }
      }
      newObj["default"] = obj;
      if (cache) {
        cache.set(obj, newObj);
      }
      return newObj;
    }
    var SYMBOL = _supportedFormulas["default"];
    exports.SYMBOL = SYMBOL;
    function func(symbol) {
      return function __formulaFunction() {
        symbol = symbol.toUpperCase();
        var symbolParts = symbol.split(".");
        var foundFormula = false;
        var result;
        if (symbolParts.length === 1) {
          if (formulajs[symbolParts[0]]) {
            foundFormula = true;
            result = formulajs[symbolParts[0]].apply(formulajs, arguments);
          }
        } else {
          var length = symbolParts.length;
          var index = 0;
          var nestedFormula = formulajs;
          while (index < length) {
            nestedFormula = nestedFormula[symbolParts[index]];
            index++;
            if (!nestedFormula) {
              nestedFormula = null;
              break;
            }
          }
          if (nestedFormula) {
            foundFormula = true;
            result = nestedFormula.apply(void 0, arguments);
          }
        }
        if (!foundFormula) {
          throw Error(_error.ERROR_NAME);
        }
        return result;
      };
    }
    func.isFactory = true;
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/greater-than.js
var require_greater_than = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/greater-than.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = ">";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 > exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/greater-than-or-equal.js
var require_greater_than_or_equal = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/greater-than-or-equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = ">=";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 >= exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/less-than.js
var require_less_than = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/less-than.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = "<";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 < exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/less-than-or-equal.js
var require_less_than_or_equal = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/less-than-or-equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = "<=";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 <= exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/minus.js
var require_minus = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/minus.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var _number2 = require_number();
    var _error = require_error();
    var SYMBOL = "-";
    exports.SYMBOL = SYMBOL;
    function func(first) {
      for (var _len = arguments.length, rest = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
        rest[_key - 1] = arguments[_key];
      }
      var result = rest.reduce(function(acc, value) {
        return acc - (0, _number2.toNumber)(value);
      }, (0, _number2.toNumber)(first));
      if (isNaN(result)) {
        throw Error(_error.ERROR_VALUE);
      }
      return result;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/multiply.js
var require_multiply = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/multiply.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var _number2 = require_number();
    var _error = require_error();
    var SYMBOL = "*";
    exports.SYMBOL = SYMBOL;
    function func(first) {
      for (var _len = arguments.length, rest = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
        rest[_key - 1] = arguments[_key];
      }
      var result = rest.reduce(function(acc, value) {
        return acc * (0, _number2.toNumber)(value);
      }, (0, _number2.toNumber)(first));
      if (isNaN(result)) {
        throw Error(_error.ERROR_VALUE);
      }
      return result;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/not-equal.js
var require_not_equal = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/not-equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var SYMBOL = "<>";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      return exp1 !== exp2;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/power.js
var require_power = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/operator/power.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.SYMBOL = void 0;
    exports["default"] = func;
    var _number2 = require_number();
    var _error = require_error();
    var SYMBOL = "^";
    exports.SYMBOL = SYMBOL;
    function func(exp1, exp2) {
      var result = Math.pow((0, _number2.toNumber)(exp1), (0, _number2.toNumber)(exp2));
      if (isNaN(result)) {
        throw Error(_error.ERROR_VALUE);
      }
      return result;
    }
    func.SYMBOL = SYMBOL;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/evaluate-by-operator.js
var require_evaluate_by_operator = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/evaluate-by-operator/evaluate-by-operator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports["default"] = evaluateByOperator;
    exports.registerOperation = registerOperation;
    var _add = _interopRequireDefault(require_add());
    var _ampersand = _interopRequireDefault(require_ampersand());
    var _divide = _interopRequireDefault(require_divide());
    var _equal = _interopRequireDefault(require_equal());
    var _formulaFunction = _interopRequireDefault(require_formula_function());
    var _greaterThan = _interopRequireDefault(require_greater_than());
    var _greaterThanOrEqual = _interopRequireDefault(require_greater_than_or_equal());
    var _lessThan = _interopRequireDefault(require_less_than());
    var _lessThanOrEqual = _interopRequireDefault(require_less_than_or_equal());
    var _minus = _interopRequireDefault(require_minus());
    var _multiply = _interopRequireDefault(require_multiply());
    var _notEqual = _interopRequireDefault(require_not_equal());
    var _power = _interopRequireDefault(require_power());
    var _error = require_error();
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    function _toConsumableArray2(arr) {
      return _arrayWithoutHoles2(arr) || _iterableToArray2(arr) || _unsupportedIterableToArray18(arr) || _nonIterableSpread2();
    }
    function _nonIterableSpread2() {
      throw new TypeError("Invalid attempt to spread non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
    }
    function _unsupportedIterableToArray18(o, minLen) {
      if (!o) return;
      if (typeof o === "string") return _arrayLikeToArray18(o, minLen);
      var n = Object.prototype.toString.call(o).slice(8, -1);
      if (n === "Object" && o.constructor) n = o.constructor.name;
      if (n === "Map" || n === "Set") return Array.from(o);
      if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return _arrayLikeToArray18(o, minLen);
    }
    function _iterableToArray2(iter) {
      if (typeof Symbol !== "undefined" && iter[Symbol.iterator] != null || iter["@@iterator"] != null) return Array.from(iter);
    }
    function _arrayWithoutHoles2(arr) {
      if (Array.isArray(arr)) return _arrayLikeToArray18(arr);
    }
    function _arrayLikeToArray18(arr, len) {
      if (len == null || len > arr.length) len = arr.length;
      for (var i2 = 0, arr2 = new Array(len); i2 < len; i2++) {
        arr2[i2] = arr[i2];
      }
      return arr2;
    }
    var availableOperators = /* @__PURE__ */ Object.create(null);
    function evaluateByOperator(operator) {
      var params = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : [];
      operator = operator.toUpperCase();
      if (!availableOperators[operator]) {
        throw Error(_error.ERROR_NAME);
      }
      return availableOperators[operator].apply(availableOperators, _toConsumableArray2(params));
    }
    function registerOperation(symbol, func) {
      if (!Array.isArray(symbol)) {
        symbol = [symbol.toUpperCase()];
      }
      symbol.forEach(function(s) {
        if (func.isFactory) {
          availableOperators[s] = func(s);
        } else {
          availableOperators[s] = func;
        }
      });
    }
    registerOperation(_add["default"].SYMBOL, _add["default"]);
    registerOperation(_ampersand["default"].SYMBOL, _ampersand["default"]);
    registerOperation(_divide["default"].SYMBOL, _divide["default"]);
    registerOperation(_equal["default"].SYMBOL, _equal["default"]);
    registerOperation(_power["default"].SYMBOL, _power["default"]);
    registerOperation(_formulaFunction["default"].SYMBOL, _formulaFunction["default"]);
    registerOperation(_greaterThan["default"].SYMBOL, _greaterThan["default"]);
    registerOperation(_greaterThanOrEqual["default"].SYMBOL, _greaterThanOrEqual["default"]);
    registerOperation(_lessThan["default"].SYMBOL, _lessThan["default"]);
    registerOperation(_lessThanOrEqual["default"].SYMBOL, _lessThanOrEqual["default"]);
    registerOperation(_multiply["default"].SYMBOL, _multiply["default"]);
    registerOperation(_notEqual["default"].SYMBOL, _notEqual["default"]);
    registerOperation(_minus["default"].SYMBOL, _minus["default"]);
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/grammar-parser/grammar-parser.js
var require_grammar_parser = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/grammar-parser/grammar-parser.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.Parser = Parser2;
    var simpleSheetName = "[\\p{L}\\p{N}\\p{M}_.]+";
    var quotedSheetName = "'(?:(?!').|'')*'";
    var sheetNameRegexp = "(?:".concat(simpleSheetName, "|").concat(quotedSheetName, ")!");
    var ABSOLUTE_CELL = new RegExp("^(?:".concat(sheetNameRegexp, ")?(?:[$][A-Za-z]+[$][0-9]+)"), "u");
    var MIXED_CELL_COL = new RegExp("^(?:".concat(sheetNameRegexp, ")?(?:[$][A-Za-z]+[0-9]*)"), "u");
    var MIXED_CELL_ROW = new RegExp("^(?:".concat(sheetNameRegexp, ")?(?:[A-Za-z]*[$][0-9]+)"), "u");
    var RELATIVE_CELL = new RegExp("^(?:".concat(sheetNameRegexp, ")?(?:(?:[A-Za-z]+[0-9]*)|(?:[A-Za-z]*[0-9]+))(?!\\d)(?!\\.)"), "u");
    var NUMONLY = /^(?:[0-9]+$)/;
    var stackCache;
    var o = function o2(k, v, _o, l) {
      for (_o = _o || {}, l = k.length; l--; _o[k[l]] = v) {
        ;
      }
      return _o;
    };
    var $V0 = [1, 5];
    var $V1 = [1, 8];
    var $V2 = [1, 6];
    var $V3 = [1, 7];
    var $V4 = [1, 9];
    var $V5 = [1, 14];
    var $V6 = [1, 15];
    var $V7 = [1, 16];
    var $V8 = [1, 12];
    var $V9 = [1, 13];
    var $Va = [1, 17];
    var $Vb = [1, 19];
    var $Vc = [1, 20];
    var $Vd = [1, 21];
    var $Ve = [1, 22];
    var $Vf = [1, 23];
    var $Vg = [1, 24];
    var $Vh = [1, 25];
    var $Vi = [1, 26];
    var $Vj = [1, 27];
    var $Vk = [1, 28];
    var $Vl = [5, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 29, 30];
    var $Vm = [5, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 29, 30, 32];
    var $Vn = [5, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 29, 30, 34];
    var $Vo = [5, 10, 11, 13, 14, 15, 16, 17, 29, 30];
    var $Vp = [5, 10, 13, 14, 15, 16, 29, 30];
    var $Vq = [5, 10, 11, 13, 14, 15, 16, 17, 18, 19, 29, 30];
    var $Vr = [13, 29, 30];
    var parser = {
      trace: function trace() {
      },
      yy: {},
      symbols_: {
        error: 2,
        expressions: 3,
        expression: 4,
        EOF: 5,
        variableSequence: 6,
        number: 7,
        STRING: 8,
        "&": 9,
        "=": 10,
        "+": 11,
        "(": 12,
        ")": 13,
        "<": 14,
        ">": 15,
        NOT: 16,
        "-": 17,
        "*": 18,
        "/": 19,
        "^": 20,
        FUNCTION: 21,
        expseq: 22,
        cell: 23,
        ABSOLUTE_CELL: 24,
        RELATIVE_CELL: 25,
        MIXED_CELL: 26,
        ":": 27,
        ARRAY: 28,
        ";": 29,
        ",": 30,
        VARIABLE: 31,
        DECIMAL: 32,
        NUMBER: 33,
        "%": 34,
        ERROR: 35,
        $accept: 0,
        $end: 1
      },
      terminals_: {
        5: "EOF",
        8: "STRING",
        9: "&",
        10: "=",
        11: "+",
        12: "(",
        13: ")",
        14: "<",
        15: ">",
        16: "NOT",
        17: "-",
        18: "*",
        19: "/",
        20: "^",
        21: "FUNCTION",
        24: "ABSOLUTE_CELL",
        25: "RELATIVE_CELL",
        26: "MIXED_CELL",
        27: ":",
        28: "ARRAY",
        29: ";",
        30: ",",
        31: "VARIABLE",
        32: "DECIMAL",
        33: "NUMBER",
        34: "%",
        35: "ERROR"
      },
      productions_: [0, [3, 2], [4, 1], [4, 1], [4, 1], [4, 3], [4, 3], [4, 3], [4, 3], [4, 4], [4, 4], [4, 4], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 2], [4, 2], [4, 3], [4, 4], [4, 1], [4, 1], [4, 2], [23, 1], [23, 1], [23, 1], [23, 3], [23, 3], [23, 3], [23, 3], [23, 3], [23, 3], [23, 3], [23, 3], [23, 3], [22, 1], [22, 1], [22, 3], [22, 3], [6, 1], [6, 3], [7, 1], [7, 3], [7, 2], [2, 1]],
      performAction: function anonymous(yytext, yyleng, yylineno, yy, yystate, $$, _$) {
        var $0 = $$.length - 1;
        switch (yystate) {
          case 1:
            return $$[$0 - 1];
            break;
          case 2:
            this.$ = yy.callVariable($$[$0][0]);
            break;
          case 3:
            this.$ = yy.toNumber($$[$0]);
            break;
          case 4:
            this.$ = yy.trimEdges($$[$0]);
            break;
          case 5:
            this.$ = yy.evaluateByOperator("&", [$$[$0 - 2], $$[$0]]);
            break;
          case 6:
            this.$ = yy.evaluateByOperator("=", [$$[$0 - 2], $$[$0]]);
            break;
          case 7:
            this.$ = yy.evaluateByOperator("+", [$$[$0 - 2], $$[$0]]);
            break;
          case 8:
            this.$ = $$[$0 - 1];
            break;
          case 9:
            this.$ = yy.evaluateByOperator("<=", [$$[$0 - 3], $$[$0]]);
            break;
          case 10:
            this.$ = yy.evaluateByOperator(">=", [$$[$0 - 3], $$[$0]]);
            break;
          case 11:
            this.$ = yy.evaluateByOperator("<>", [$$[$0 - 3], $$[$0]]);
            break;
          case 12:
            this.$ = yy.evaluateByOperator("NOT", [$$[$0 - 2], $$[$0]]);
            break;
          case 13:
            this.$ = yy.evaluateByOperator(">", [$$[$0 - 2], $$[$0]]);
            break;
          case 14:
            this.$ = yy.evaluateByOperator("<", [$$[$0 - 2], $$[$0]]);
            break;
          case 15:
            this.$ = yy.evaluateByOperator("-", [$$[$0 - 2], $$[$0]]);
            break;
          case 16:
            this.$ = yy.evaluateByOperator("*", [$$[$0 - 2], $$[$0]]);
            break;
          case 17:
            this.$ = yy.evaluateByOperator("/", [$$[$0 - 2], $$[$0]]);
            break;
          case 18:
            this.$ = yy.evaluateByOperator("^", [$$[$0 - 2], $$[$0]]);
            break;
          case 19:
            var n1 = yy.invertNumber($$[$0]);
            this.$ = n1;
            if (isNaN(this.$)) {
              this.$ = 0;
            }
            break;
          case 20:
            var n1 = yy.toNumber($$[$0]);
            this.$ = n1;
            if (isNaN(this.$)) {
              this.$ = 0;
            }
            break;
          case 21:
            this.$ = yy.callFunction($$[$0 - 2]);
            break;
          case 22:
            this.$ = yy.callFunction($$[$0 - 3], $$[$0 - 1]);
            break;
          case 26:
          case 27:
          case 28:
            this.$ = yy.cellValue($$[$0]);
            break;
          case 29:
          case 30:
          case 31:
          case 32:
          case 33:
          case 34:
          case 35:
          case 36:
          case 37:
            this.$ = yy.rangeValue($$[$0 - 2], $$[$0]);
            break;
          case 38:
          case 42:
            this.$ = [$$[$0]];
            break;
          case 39:
            this.$ = yy.trimEdges(yytext).split(",");
            break;
          case 40:
          case 41:
            $$[$0 - 2].push($$[$0]);
            this.$ = $$[$0 - 2];
            break;
          case 43:
            this.$ = Array.isArray($$[$0 - 2]) ? $$[$0 - 2] : [$$[$0 - 2]];
            this.$.push($$[$0]);
            break;
          case 44:
            this.$ = $$[$0];
            break;
          case 45:
            this.$ = ($$[$0 - 2] + "." + $$[$0]) * 1;
            break;
          case 46:
            this.$ = $$[$0 - 1] * 0.01;
            break;
          case 47:
            this.$ = yy.throwError($$[$0]);
            break;
        }
      },
      table: [{
        2: 11,
        3: 1,
        4: 2,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        1: [3]
      }, {
        5: [1, 18],
        9: $Vb,
        10: $Vc,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }, o($Vl, [2, 2], {
        32: [1, 29]
      }), o($Vl, [2, 3], {
        34: [1, 30]
      }), o($Vl, [2, 4]), {
        2: 11,
        4: 31,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 32,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 33,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        12: [1, 34]
      }, o($Vl, [2, 23]), o($Vl, [2, 24], {
        2: 35,
        35: $Va
      }), o($Vm, [2, 42]), o($Vn, [2, 44], {
        32: [1, 36]
      }), o($Vl, [2, 26], {
        27: [1, 37]
      }), o($Vl, [2, 27], {
        27: [1, 38]
      }), o($Vl, [2, 28], {
        27: [1, 39]
      }), o([5, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 29, 30, 35], [2, 47]), {
        1: [2, 1]
      }, {
        2: 11,
        4: 40,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 41,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 42,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 45,
        6: 3,
        7: 4,
        8: $V0,
        10: [1, 43],
        11: $V1,
        12: $V2,
        15: [1, 44],
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 47,
        6: 3,
        7: 4,
        8: $V0,
        10: [1, 46],
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 48,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 49,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 50,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 51,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 52,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        31: [1, 53]
      }, o($Vn, [2, 46]), {
        9: $Vb,
        10: $Vc,
        11: $Vd,
        13: [1, 54],
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }, o($Vo, [2, 19], {
        9: $Vb,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vo, [2, 20], {
        9: $Vb,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), {
        2: 11,
        4: 57,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        13: [1, 55],
        17: $V3,
        21: $V4,
        22: 56,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        28: [1, 58],
        31: $V8,
        33: $V9,
        35: $Va
      }, o($Vl, [2, 25]), {
        33: [1, 59]
      }, {
        24: [1, 60],
        25: [1, 61],
        26: [1, 62]
      }, {
        24: [1, 63],
        25: [1, 64],
        26: [1, 65]
      }, {
        24: [1, 66],
        25: [1, 67],
        26: [1, 68]
      }, o($Vl, [2, 5]), o([5, 10, 13, 29, 30], [2, 6], {
        9: $Vb,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vo, [2, 7], {
        9: $Vb,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), {
        2: 11,
        4: 69,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 70,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, o($Vp, [2, 14], {
        9: $Vb,
        11: $Vd,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), {
        2: 11,
        4: 71,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, o($Vp, [2, 13], {
        9: $Vb,
        11: $Vd,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o([5, 10, 13, 16, 29, 30], [2, 12], {
        9: $Vb,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vo, [2, 15], {
        9: $Vb,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vq, [2, 16], {
        9: $Vb,
        20: $Vk
      }), o($Vq, [2, 17], {
        9: $Vb,
        20: $Vk
      }), o([5, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 29, 30], [2, 18], {
        9: $Vb
      }), o($Vm, [2, 43]), o($Vl, [2, 8]), o($Vl, [2, 21]), {
        13: [1, 72],
        29: [1, 73],
        30: [1, 74]
      }, o($Vr, [2, 38], {
        9: $Vb,
        10: $Vc,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vr, [2, 39]), o($Vn, [2, 45]), o($Vl, [2, 29]), o($Vl, [2, 30]), o($Vl, [2, 31]), o($Vl, [2, 32]), o($Vl, [2, 33]), o($Vl, [2, 34]), o($Vl, [2, 35]), o($Vl, [2, 36]), o($Vl, [2, 37]), o($Vp, [2, 9], {
        9: $Vb,
        11: $Vd,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vp, [2, 11], {
        9: $Vb,
        11: $Vd,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vp, [2, 10], {
        9: $Vb,
        11: $Vd,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vl, [2, 22]), {
        2: 11,
        4: 75,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, {
        2: 11,
        4: 76,
        6: 3,
        7: 4,
        8: $V0,
        11: $V1,
        12: $V2,
        17: $V3,
        21: $V4,
        23: 10,
        24: $V5,
        25: $V6,
        26: $V7,
        31: $V8,
        33: $V9,
        35: $Va
      }, o($Vr, [2, 40], {
        9: $Vb,
        10: $Vc,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      }), o($Vr, [2, 41], {
        9: $Vb,
        10: $Vc,
        11: $Vd,
        14: $Ve,
        15: $Vf,
        16: $Vg,
        17: $Vh,
        18: $Vi,
        19: $Vj,
        20: $Vk
      })],
      defaultActions: {
        18: [2, 1]
      },
      parseError: function parseError(str, hash) {
        if (hash.recoverable) {
          this.trace(str);
        } else {
          var error2 = new Error(str);
          error2.hash = hash;
          throw error2;
        }
      },
      parse: function parse2(input) {
        var self = this, stack = [0], tstack = [], vstack = [null], lstack = [], table = this.table, yytext = "", yylineno = 0, yyleng = 0, recovering = 0, TERROR = 2, EOF = 1;
        var args = lstack.slice.call(arguments, 1);
        var lexer2 = Object.create(this.lexer);
        var sharedState = {
          yy: {}
        };
        for (var k in this.yy) {
          if (Object.prototype.hasOwnProperty.call(this.yy, k)) {
            sharedState.yy[k] = this.yy[k];
          }
        }
        lexer2.setInput(input, sharedState.yy);
        sharedState.yy.lexer = lexer2;
        sharedState.yy.parser = this;
        if (typeof lexer2.yylloc == "undefined") {
          lexer2.yylloc = {};
        }
        var yyloc = lexer2.yylloc;
        lstack.push(yyloc);
        var ranges = lexer2.options && lexer2.options.ranges;
        if (typeof sharedState.yy.parseError === "function") {
          this.parseError = sharedState.yy.parseError;
        } else {
          this.parseError = Object.getPrototypeOf(this).parseError;
        }
        function popStack(n) {
          stack.length = stack.length - 2 * n;
          vstack.length = vstack.length - n;
          lstack.length = lstack.length - n;
        }
        var lex = function lex2() {
          var token;
          token = lexer2.lex() || EOF;
          if (typeof token !== "number") {
            token = self.symbols_[token] || token;
          }
          return token;
        };
        var symbol, preErrorSymbol, state, action, a, r, yyval = {}, p, len, newState, expected;
        while (true) {
          stackCache = stack;
          state = stack[stack.length - 1];
          if (this.defaultActions[state]) {
            action = this.defaultActions[state];
          } else {
            if (symbol === null || typeof symbol == "undefined") {
              symbol = lex();
            }
            action = table[state] && table[state][symbol];
          }
          if (typeof action === "undefined" || !action.length || !action[0]) {
            var locateNearestErrorRecoveryRule = function locateNearestErrorRecoveryRule2(state2) {
              var stack_probe = stack.length - 1;
              var depth = 0;
              for (; ; ) {
                if (TERROR.toString() in table[state2]) {
                  return depth;
                }
                if (state2 === 0 || stack_probe < 2) {
                  return false;
                }
                stack_probe -= 2;
                state2 = stack[stack_probe];
                ++depth;
              }
            };
            var error_rule_depth;
            var errStr = "";
            if (!recovering) {
              error_rule_depth = locateNearestErrorRecoveryRule(state);
              expected = [];
              for (p in table[state]) {
                if (this.terminals_[p] && p > TERROR) {
                  expected.push("'" + this.terminals_[p] + "'");
                }
              }
              if (lexer2.showPosition) {
                errStr = "Parse error on line " + (yylineno + 1) + ":\n" + lexer2.showPosition() + "\nExpecting " + expected.join(", ") + ", got '" + (this.terminals_[symbol] || symbol) + "'";
              } else {
                errStr = "Parse error on line " + (yylineno + 1) + ": Unexpected " + (symbol == EOF ? "end of input" : "'" + (this.terminals_[symbol] || symbol) + "'");
              }
              this.parseError(errStr, {
                text: lexer2.match,
                token: this.terminals_[symbol] || symbol,
                line: lexer2.yylineno,
                loc: yyloc,
                expected,
                recoverable: error_rule_depth !== false
              });
            } else if (preErrorSymbol !== EOF) {
              error_rule_depth = locateNearestErrorRecoveryRule(state);
            }
            if (recovering == 3) {
              if (symbol === EOF || preErrorSymbol === EOF) {
                throw new Error(errStr || "Parsing halted while starting to recover from another error.");
              }
              yyleng = lexer2.yyleng;
              yytext = lexer2.yytext;
              yylineno = lexer2.yylineno;
              yyloc = lexer2.yylloc;
              symbol = lex();
            }
            if (error_rule_depth === false) {
              throw new Error(errStr || "Parsing halted. No suitable error recovery rule available.");
            }
            popStack(error_rule_depth);
            preErrorSymbol = symbol == TERROR ? null : symbol;
            symbol = TERROR;
            state = stack[stack.length - 1];
            action = table[state] && table[state][TERROR];
            recovering = 3;
          }
          if (action[0] instanceof Array && action.length > 1) {
            throw new Error("Parse Error: multiple actions possible at state: " + state + ", token: " + symbol);
          }
          switch (action[0]) {
            case 1:
              stack.push(symbol);
              vstack.push(lexer2.yytext);
              lstack.push(lexer2.yylloc);
              stack.push(action[1]);
              symbol = null;
              if (!preErrorSymbol) {
                yyleng = lexer2.yyleng;
                yytext = lexer2.yytext;
                yylineno = lexer2.yylineno;
                yyloc = lexer2.yylloc;
                if (recovering > 0) {
                  recovering--;
                }
              } else {
                symbol = preErrorSymbol;
                preErrorSymbol = null;
              }
              break;
            case 2:
              len = this.productions_[action[1]][1];
              yyval.$ = vstack[vstack.length - len];
              yyval._$ = {
                first_line: lstack[lstack.length - (len || 1)].first_line,
                last_line: lstack[lstack.length - 1].last_line,
                first_column: lstack[lstack.length - (len || 1)].first_column,
                last_column: lstack[lstack.length - 1].last_column
              };
              if (ranges) {
                yyval._$.range = [lstack[lstack.length - (len || 1)].range[0], lstack[lstack.length - 1].range[1]];
              }
              r = this.performAction.apply(yyval, [yytext, yyleng, yylineno, sharedState.yy, action[1], vstack, lstack].concat(args));
              if (typeof r !== "undefined") {
                return r;
              }
              if (len) {
                stack = stack.slice(0, -1 * len * 2);
                vstack = vstack.slice(0, -1 * len);
                lstack = lstack.slice(0, -1 * len);
              }
              stack.push(this.productions_[action[1]][0]);
              vstack.push(yyval.$);
              lstack.push(yyval._$);
              newState = table[stack[stack.length - 2]][stack[stack.length - 1]];
              stack.push(newState);
              break;
            case 3:
              return true;
          }
        }
        return true;
      }
    };
    var lexer = /* @__PURE__ */ (function() {
      var lexer2 = {
        EOF: 1,
        parseError: function parseError(str, hash) {
          if (this.yy.parser) {
            this.yy.parser.parseError(str, hash);
          } else {
            throw new Error(str);
          }
        },
        // resets the lexer, sets new input
        setInput: function setInput(input, yy) {
          this.yy = yy || this.yy || {};
          this._input = input;
          this._more = this._backtrack = this.done = false;
          this.yylineno = this.yyleng = 0;
          this.yytext = this.matched = this.match = "";
          this.conditionStack = ["INITIAL"];
          this.yylloc = {
            first_line: 1,
            first_column: 0,
            last_line: 1,
            last_column: 0
          };
          if (this.options.ranges) {
            this.yylloc.range = [0, 0];
          }
          this.offset = 0;
          return this;
        },
        // consumes and returns one char from the input
        input: function input() {
          var ch2 = this._input[0];
          this.yytext += ch2;
          this.yyleng++;
          this.offset++;
          this.match += ch2;
          this.matched += ch2;
          var lines = ch2.match(/(?:\r\n?|\n).*/g);
          if (lines) {
            this.yylineno++;
            this.yylloc.last_line++;
          } else {
            this.yylloc.last_column++;
          }
          if (this.options.ranges) {
            this.yylloc.range[1]++;
          }
          this._input = this._input.slice(1);
          return ch2;
        },
        // unshifts one char (or a string) into the input
        unput: function unput(ch2) {
          var len = ch2.length;
          var lines = ch2.split(/(?:\r\n?|\n)/g);
          this._input = ch2 + this._input;
          this.yytext = this.yytext.substr(0, this.yytext.length - len);
          this.offset -= len;
          var oldLines = this.match.split(/(?:\r\n?|\n)/g);
          this.match = this.match.substr(0, this.match.length - 1);
          this.matched = this.matched.substr(0, this.matched.length - 1);
          if (lines.length - 1) {
            this.yylineno -= lines.length - 1;
          }
          var r = this.yylloc.range;
          this.yylloc = {
            first_line: this.yylloc.first_line,
            last_line: this.yylineno + 1,
            first_column: this.yylloc.first_column,
            last_column: lines ? (lines.length === oldLines.length ? this.yylloc.first_column : 0) + oldLines[oldLines.length - lines.length].length - lines[0].length : this.yylloc.first_column - len
          };
          if (this.options.ranges) {
            this.yylloc.range = [r[0], r[0] + this.yyleng - len];
          }
          this.yyleng = this.yytext.length;
          return this;
        },
        // When called from action, caches matched text and appends it on next action
        more: function more() {
          this._more = true;
          return this;
        },
        // When called from action, signals the lexer that this rule fails to match the input, so the next matching rule (regex) should be tested instead.
        reject: function reject() {
          if (this.options.backtrack_lexer) {
            this._backtrack = true;
          } else {
            return this.parseError("Lexical error on line " + (this.yylineno + 1) + ". You can only invoke reject() in the lexer when the lexer is of the backtracking persuasion (options.backtrack_lexer = true).\n" + this.showPosition(), {
              text: "",
              token: null,
              line: this.yylineno
            });
          }
          return this;
        },
        // retain first n characters of the match
        less: function less(n) {
          this.unput(this.match.slice(n));
        },
        // displays already matched input, i.e. for error messages
        pastInput: function pastInput() {
          var past = this.matched.substr(0, this.matched.length - this.match.length);
          return (past.length > 20 ? "..." : "") + past.substr(-20).replace(/\n/g, "");
        },
        // displays upcoming input, i.e. for error messages
        upcomingInput: function upcomingInput() {
          var next = this.match;
          if (next.length < 20) {
            next += this._input.substr(0, 20 - next.length);
          }
          return (next.substr(0, 20) + (next.length > 20 ? "..." : "")).replace(/\n/g, "");
        },
        // displays the character position where the lexing error occurred, i.e. for error messages
        showPosition: function showPosition() {
          var pre = this.pastInput();
          var c = new Array(pre.length + 1).join("-");
          return pre + this.upcomingInput() + "\n" + c + "^";
        },
        // test the lexed token: return FALSE when not a match, otherwise return token
        test_match: function test_match(match, indexed_rule) {
          var token, lines, backup;
          if (this.options.backtrack_lexer) {
            backup = {
              yylineno: this.yylineno,
              yylloc: {
                first_line: this.yylloc.first_line,
                last_line: this.last_line,
                first_column: this.yylloc.first_column,
                last_column: this.yylloc.last_column
              },
              yytext: this.yytext,
              match: this.match,
              matches: this.matches,
              matched: this.matched,
              yyleng: this.yyleng,
              offset: this.offset,
              _more: this._more,
              _input: this._input,
              yy: this.yy,
              conditionStack: this.conditionStack.slice(0),
              done: this.done
            };
            if (this.options.ranges) {
              backup.yylloc.range = this.yylloc.range.slice(0);
            }
          }
          lines = match[0].match(/(?:\r\n?|\n).*/g);
          if (lines) {
            this.yylineno += lines.length;
          }
          this.yylloc = {
            first_line: this.yylloc.last_line,
            last_line: this.yylineno + 1,
            first_column: this.yylloc.last_column,
            last_column: lines ? lines[lines.length - 1].length - lines[lines.length - 1].match(/\r?\n?/)[0].length : this.yylloc.last_column + match[0].length
          };
          this.yytext += match[0];
          this.match += match[0];
          this.matches = match;
          this.yyleng = this.yytext.length;
          if (this.options.ranges) {
            this.yylloc.range = [this.offset, this.offset += this.yyleng];
          }
          this._more = false;
          this._backtrack = false;
          this._input = this._input.slice(match[0].length);
          this.matched += match[0];
          token = this.performAction.call(this, this.yy, this, indexed_rule, this.conditionStack[this.conditionStack.length - 1]);
          if (this.done && this._input) {
            this.done = false;
          }
          if (token) {
            return token;
          } else if (this._backtrack) {
            for (var k in backup) {
              this[k] = backup[k];
            }
            return false;
          }
          return false;
        },
        // return next match in input
        next: function next() {
          if (this.done) {
            return this.EOF;
          }
          if (!this._input) {
            this.done = true;
          }
          var token, match, tempMatch, index;
          if (!this._more) {
            this.yytext = "";
            this.match = "";
          }
          var rules = this._currentRules();
          for (var i2 = 0; i2 < rules.length; i2++) {
            tempMatch = this._input.match(this.rules[rules[i2]]);
            if (tempMatch && (!match || tempMatch[0].length > match[0].length)) {
              match = tempMatch;
              index = i2;
              var stackLen = stackCache.length;
              if (rules[i2] === 8 && match[0].match(NUMONLY) && !(match.input.slice(match[0].length)[0] === ":" || stackLen > 3 && stackCache[stackLen - 4] === 25 && stackCache[stackLen - 2] === 27)) {
                match = false;
                continue;
              }
              if (this.options.backtrack_lexer) {
                token = this.test_match(tempMatch, rules[i2]);
                if (token !== false) {
                  return token;
                } else if (this._backtrack) {
                  match = false;
                  continue;
                } else {
                  return false;
                }
              } else if (!this.options.flex) {
                break;
              }
            }
          }
          if (match) {
            token = this.test_match(match, rules[index]);
            if (token !== false) {
              return token;
            }
            return false;
          }
          if (this._input === "") {
            return this.EOF;
          } else {
            return this.parseError("Lexical error on line " + (this.yylineno + 1) + ". Unrecognized text.\n" + this.showPosition(), {
              text: "",
              token: null,
              line: this.yylineno
            });
          }
        },
        // return next match that has a token
        lex: function lex() {
          var r = this.next();
          if (r) {
            return r;
          } else {
            return this.lex();
          }
        },
        // activates a new lexer condition state (pushes the new lexer condition state onto the condition stack)
        begin: function begin(condition) {
          this.conditionStack.push(condition);
        },
        // pop the previously active lexer condition state off the condition stack
        popState: function popState() {
          var n = this.conditionStack.length - 1;
          if (n > 0) {
            return this.conditionStack.pop();
          } else {
            return this.conditionStack[0];
          }
        },
        // produce the lexer rule set which is active for the currently active lexer condition state
        _currentRules: function _currentRules() {
          if (this.conditionStack.length && this.conditionStack[this.conditionStack.length - 1]) {
            return this.conditions[this.conditionStack[this.conditionStack.length - 1]].rules;
          } else {
            return this.conditions["INITIAL"].rules;
          }
        },
        // return the currently active lexer condition state; when an index argument is provided it produces the N-th previous condition state, if available
        topState: function topState(n) {
          n = this.conditionStack.length - 1 - Math.abs(n || 0);
          if (n >= 0) {
            return this.conditionStack[n];
          } else {
            return "INITIAL";
          }
        },
        // alias for begin(condition)
        pushState: function pushState(condition) {
          this.begin(condition);
        },
        // return the number of states currently on the stack
        stateStackSize: function stateStackSize() {
          return this.conditionStack.length;
        },
        options: {},
        performAction: function anonymous(yy, yy_, $avoiding_name_collisions, YY_START) {
          var YYSTATE = YY_START;
          switch ($avoiding_name_collisions) {
            case 0:
              break;
            case 1:
              return 8;
              break;
            case 2:
              return 8;
              break;
            case 3:
              return 21;
              break;
            case 4:
              return 35;
              break;
            case 5:
              return 24;
              break;
            case 6:
              return 26;
              break;
            case 7:
              return 26;
              break;
            case 8:
              return 25;
              break;
            case 9:
              return 21;
              break;
            case 10:
              return 31;
              break;
            case 11:
              return 31;
              break;
            case 12:
              return 33;
              break;
            case 13:
              return 28;
              break;
            case 14:
              return 9;
              break;
            case 15:
              return " ";
              break;
            case 16:
              return 32;
              break;
            case 17:
              return 27;
              break;
            case 18:
              return 29;
              break;
            case 19:
              return 30;
              break;
            case 20:
              return 18;
              break;
            case 21:
              return 19;
              break;
            case 22:
              return 17;
              break;
            case 23:
              return 11;
              break;
            case 24:
              return 20;
              break;
            case 25:
              return 12;
              break;
            case 26:
              return 13;
              break;
            case 27:
              return 15;
              break;
            case 28:
              return 14;
              break;
            case 29:
              return 16;
              break;
            case 30:
              return '"';
              break;
            case 31:
              return "'";
              break;
            case 32:
              return "!";
              break;
            case 33:
              return 10;
              break;
            case 34:
              return 34;
              break;
            case 35:
              return "#";
              break;
            case 36:
              return 5;
              break;
          }
        },
        rules: [/^(?:\s+)/, /^(?:"(\\["]|[^"])*")/, /^(?:'(\\[']|[^'])*'[^'!])/, /^(?:[A-Za-z]{1,}[A-Za-z_0-9\.]+(?=[(]))/, /^(?:#[A-Z0-9\/]+(!|\?)?)/, ABSOLUTE_CELL, MIXED_CELL_COL, MIXED_CELL_ROW, RELATIVE_CELL, /^(?:[A-Za-z\.]+(?=[(]))/, /^(?:[A-Za-z]{1,}[A-Za-z_0-9]+)/, /^(?:[A-Za-z_]+)/, /^(?:[0-9]+)/, /^(?:\[(.*)?\])/, /^(?:&)/, /^(?: )/, /^(?:[.])/, /^(?::)/, /^(?:;)/, /^(?:,)/, /^(?:\*)/, /^(?:\/)/, /^(?:-)/, /^(?:\+)/, /^(?:\^)/, /^(?:\()/, /^(?:\))/, /^(?:>)/, /^(?:<)/, /^(?:NOT\b)/, /^(?:")/, /^(?:')/, /^(?:!)/, /^(?:=)/, /^(?:%)/, /^(?:[#])/, /^(?:$)/],
        conditions: {
          INITIAL: {
            rules: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36],
            inclusive: true
          }
        }
      };
      return lexer2;
    })();
    parser.lexer = lexer;
    function Parser2() {
      this.yy = {};
    }
    Parser2.prototype = parser;
    parser.Parser = Parser2;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/string.js
var require_string = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/string.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.trimEdges = trimEdges;
    function trimEdges(string3) {
      var margin = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : 1;
      string3 = string3.substring(margin, string3.length - margin);
      return string3;
    }
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/cell.js
var require_cell = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/helper/cell.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.columnIndexToLabel = columnIndexToLabel;
    exports.columnLabelToIndex = columnLabelToIndex2;
    exports.extractLabel = extractLabel;
    exports.rowIndexToLabel = rowIndexToLabel;
    exports.rowLabelToIndex = rowLabelToIndex;
    exports.toLabel = toLabel;
    function _slicedToArray4(arr, i2) {
      return _arrayWithHoles4(arr) || _iterableToArrayLimit4(arr, i2) || _unsupportedIterableToArray18(arr, i2) || _nonIterableRest4();
    }
    function _nonIterableRest4() {
      throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
    }
    function _unsupportedIterableToArray18(o, minLen) {
      if (!o) return;
      if (typeof o === "string") return _arrayLikeToArray18(o, minLen);
      var n = Object.prototype.toString.call(o).slice(8, -1);
      if (n === "Object" && o.constructor) n = o.constructor.name;
      if (n === "Map" || n === "Set") return Array.from(o);
      if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return _arrayLikeToArray18(o, minLen);
    }
    function _arrayLikeToArray18(arr, len) {
      if (len == null || len > arr.length) len = arr.length;
      for (var i2 = 0, arr2 = new Array(len); i2 < len; i2++) {
        arr2[i2] = arr[i2];
      }
      return arr2;
    }
    function _iterableToArrayLimit4(arr, i2) {
      var _i2 = arr == null ? null : typeof Symbol !== "undefined" && arr[Symbol.iterator] || arr["@@iterator"];
      if (_i2 == null) return;
      var _arr = [];
      var _n = true;
      var _d = false;
      var _s, _e;
      try {
        for (_i2 = _i2.call(arr); !(_n = (_s = _i2.next()).done); _n = true) {
          _arr.push(_s.value);
          if (i2 && _arr.length === i2) break;
        }
      } catch (err2) {
        _d = true;
        _e = err2;
      } finally {
        try {
          if (!_n && _i2["return"] != null) _i2["return"]();
        } finally {
          if (_d) throw _e;
        }
      }
      return _arr;
    }
    function _arrayWithHoles4(arr) {
      if (Array.isArray(arr)) return arr;
    }
    function rowLabelToIndex(label) {
      var result = parseInt(label, 10);
      if (isNaN(result)) {
        result = -1;
      } else {
        result = Math.max(result - 1, -1);
      }
      return result;
    }
    function rowIndexToLabel(row) {
      var result = "";
      if (row >= 0) {
        result = "".concat(row + 1);
      }
      return result;
    }
    var COLUMN_LABEL_BASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    var COLUMN_LABEL_BASE_LENGTH = COLUMN_LABEL_BASE.length;
    function columnLabelToIndex2(label) {
      var result = 0;
      if (typeof label === "string") {
        label = label.toUpperCase();
        for (var i2 = 0, j = label.length - 1; i2 < label.length; i2 += 1, j -= 1) {
          result += Math.pow(COLUMN_LABEL_BASE_LENGTH, j) * (COLUMN_LABEL_BASE.indexOf(label[i2]) + 1);
        }
      }
      --result;
      return result;
    }
    function columnIndexToLabel(column) {
      var result = "";
      while (column >= 0) {
        result = String.fromCharCode(column % COLUMN_LABEL_BASE_LENGTH + 97) + result;
        column = Math.floor(column / COLUMN_LABEL_BASE_LENGTH) - 1;
      }
      return result.toUpperCase();
    }
    var simpleSheetName = "[\\p{L}\\p{N}\\p{M}_.]+";
    var quotedSheetName = "'(?:(?!').|'')*'";
    var sheetNameRegexp = "(".concat(simpleSheetName, "|").concat(quotedSheetName, ")!");
    var LABEL_EXTRACT_REGEXP = new RegExp("^(?:".concat(sheetNameRegexp, ")?([$])?([A-Za-z]*)([$])?([0-9]*)$"), "u");
    function extractLabel(label) {
      if (typeof label !== "string" || !LABEL_EXTRACT_REGEXP.test(label)) {
        return [];
      }
      var _label$match = label.match(LABEL_EXTRACT_REGEXP), _label$match2 = _slicedToArray4(_label$match, 6), sheetNameStr = _label$match2[1], columnAbs = _label$match2[2], column = _label$match2[3].toUpperCase(), rowAbs = _label$match2[4], row = _label$match2[5];
      if (column == null && row == null) return [];
      var sheetName = sheetNameStr == null ? null : sheetNameStr.replace(/^'|'$/g, "").replace(/''/g, "'");
      return [{
        index: rowLabelToIndex(row),
        label: row,
        isAbsolute: rowAbs === "$"
      }, {
        index: columnLabelToIndex2(column),
        label: column,
        isAbsolute: columnAbs === "$"
      }, sheetName];
    }
    function toLabel(row, column) {
      var rowLabel = (row.isAbsolute ? "$" : "") + rowIndexToLabel(row.index);
      var columnLabel = (column.isAbsolute ? "$" : "") + columnIndexToLabel(column.index);
      return columnLabel + rowLabel;
    }
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/parser.js
var require_parser = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/parser.js"(exports) {
    "use strict";
    function _typeof6(obj) {
      "@babel/helpers - typeof";
      return _typeof6 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(obj2) {
        return typeof obj2;
      } : function(obj2) {
        return obj2 && "function" == typeof Symbol && obj2.constructor === Symbol && obj2 !== Symbol.prototype ? "symbol" : typeof obj2;
      }, _typeof6(obj);
    }
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports["default"] = void 0;
    var _tinyEmitter = _interopRequireDefault(require_tiny_emitter());
    var _evaluateByOperator = _interopRequireDefault(require_evaluate_by_operator());
    var _grammarParser = require_grammar_parser();
    var _string2 = require_string();
    var _number2 = require_number();
    var _error = _interopRequireWildcard(require_error());
    var _cell = require_cell();
    function _getRequireWildcardCache(nodeInterop) {
      if (typeof WeakMap !== "function") return null;
      var cacheBabelInterop = /* @__PURE__ */ new WeakMap();
      var cacheNodeInterop = /* @__PURE__ */ new WeakMap();
      return (_getRequireWildcardCache = function _getRequireWildcardCache2(nodeInterop2) {
        return nodeInterop2 ? cacheNodeInterop : cacheBabelInterop;
      })(nodeInterop);
    }
    function _interopRequireWildcard(obj, nodeInterop) {
      if (!nodeInterop && obj && obj.__esModule) {
        return obj;
      }
      if (obj === null || _typeof6(obj) !== "object" && typeof obj !== "function") {
        return { "default": obj };
      }
      var cache = _getRequireWildcardCache(nodeInterop);
      if (cache && cache.has(obj)) {
        return cache.get(obj);
      }
      var newObj = {};
      var hasPropertyDescriptor = Object.defineProperty && Object.getOwnPropertyDescriptor;
      for (var key in obj) {
        if (key !== "default" && Object.prototype.hasOwnProperty.call(obj, key)) {
          var desc = hasPropertyDescriptor ? Object.getOwnPropertyDescriptor(obj, key) : null;
          if (desc && (desc.get || desc.set)) {
            Object.defineProperty(newObj, key, desc);
          } else {
            newObj[key] = obj[key];
          }
        }
      }
      newObj["default"] = obj;
      if (cache) {
        cache.set(obj, newObj);
      }
      return newObj;
    }
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    function _slicedToArray4(arr, i2) {
      return _arrayWithHoles4(arr) || _iterableToArrayLimit4(arr, i2) || _unsupportedIterableToArray18(arr, i2) || _nonIterableRest4();
    }
    function _nonIterableRest4() {
      throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
    }
    function _unsupportedIterableToArray18(o, minLen) {
      if (!o) return;
      if (typeof o === "string") return _arrayLikeToArray18(o, minLen);
      var n = Object.prototype.toString.call(o).slice(8, -1);
      if (n === "Object" && o.constructor) n = o.constructor.name;
      if (n === "Map" || n === "Set") return Array.from(o);
      if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return _arrayLikeToArray18(o, minLen);
    }
    function _arrayLikeToArray18(arr, len) {
      if (len == null || len > arr.length) len = arr.length;
      for (var i2 = 0, arr2 = new Array(len); i2 < len; i2++) {
        arr2[i2] = arr[i2];
      }
      return arr2;
    }
    function _iterableToArrayLimit4(arr, i2) {
      var _i2 = arr == null ? null : typeof Symbol !== "undefined" && arr[Symbol.iterator] || arr["@@iterator"];
      if (_i2 == null) return;
      var _arr = [];
      var _n = true;
      var _d = false;
      var _s, _e;
      try {
        for (_i2 = _i2.call(arr); !(_n = (_s = _i2.next()).done); _n = true) {
          _arr.push(_s.value);
          if (i2 && _arr.length === i2) break;
        }
      } catch (err2) {
        _d = true;
        _e = err2;
      } finally {
        try {
          if (!_n && _i2["return"] != null) _i2["return"]();
        } finally {
          if (_d) throw _e;
        }
      }
      return _arr;
    }
    function _arrayWithHoles4(arr) {
      if (Array.isArray(arr)) return arr;
    }
    function _classCallCheck(instance, Constructor) {
      if (!(instance instanceof Constructor)) {
        throw new TypeError("Cannot call a class as a function");
      }
    }
    function _defineProperties(target, props) {
      for (var i2 = 0; i2 < props.length; i2++) {
        var descriptor = props[i2];
        descriptor.enumerable = descriptor.enumerable || false;
        descriptor.configurable = true;
        if ("value" in descriptor) descriptor.writable = true;
        Object.defineProperty(target, descriptor.key, descriptor);
      }
    }
    function _createClass(Constructor, protoProps, staticProps) {
      if (protoProps) _defineProperties(Constructor.prototype, protoProps);
      if (staticProps) _defineProperties(Constructor, staticProps);
      Object.defineProperty(Constructor, "prototype", { writable: false });
      return Constructor;
    }
    function _inherits(subClass, superClass) {
      if (typeof superClass !== "function" && superClass !== null) {
        throw new TypeError("Super expression must either be null or a function");
      }
      subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: { value: subClass, writable: true, configurable: true } });
      Object.defineProperty(subClass, "prototype", { writable: false });
      if (superClass) _setPrototypeOf(subClass, superClass);
    }
    function _setPrototypeOf(o, p) {
      _setPrototypeOf = Object.setPrototypeOf || function _setPrototypeOf2(o2, p2) {
        o2.__proto__ = p2;
        return o2;
      };
      return _setPrototypeOf(o, p);
    }
    function _createSuper(Derived) {
      var hasNativeReflectConstruct = _isNativeReflectConstruct();
      return function _createSuperInternal() {
        var Super = _getPrototypeOf(Derived), result;
        if (hasNativeReflectConstruct) {
          var NewTarget = _getPrototypeOf(this).constructor;
          result = Reflect.construct(Super, arguments, NewTarget);
        } else {
          result = Super.apply(this, arguments);
        }
        return _possibleConstructorReturn(this, result);
      };
    }
    function _possibleConstructorReturn(self, call) {
      if (call && (_typeof6(call) === "object" || typeof call === "function")) {
        return call;
      } else if (call !== void 0) {
        throw new TypeError("Derived constructors may only return object or undefined");
      }
      return _assertThisInitialized(self);
    }
    function _assertThisInitialized(self) {
      if (self === void 0) {
        throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
      }
      return self;
    }
    function _isNativeReflectConstruct() {
      if (typeof Reflect === "undefined" || !Reflect.construct) return false;
      if (Reflect.construct.sham) return false;
      if (typeof Proxy === "function") return true;
      try {
        Boolean.prototype.valueOf.call(Reflect.construct(Boolean, [], function() {
        }));
        return true;
      } catch (e) {
        return false;
      }
    }
    function _getPrototypeOf(o) {
      _getPrototypeOf = Object.setPrototypeOf ? Object.getPrototypeOf : function _getPrototypeOf2(o2) {
        return o2.__proto__ || Object.getPrototypeOf(o2);
      };
      return _getPrototypeOf(o);
    }
    var Parser2 = /* @__PURE__ */ (function(_Emitter) {
      _inherits(Parser3, _Emitter);
      var _super = _createSuper(Parser3);
      function Parser3() {
        var _this;
        _classCallCheck(this, Parser3);
        _this = _super.call(this);
        _this.parser = new _grammarParser.Parser();
        _this.parser.yy = {
          toNumber: _number2.toNumber,
          trimEdges: _string2.trimEdges,
          invertNumber: _number2.invertNumber,
          throwError: function throwError(errorName) {
            return _this._throwError(errorName);
          },
          callVariable: function callVariable(variable) {
            return _this._callVariable(variable);
          },
          evaluateByOperator: _evaluateByOperator["default"],
          callFunction: function callFunction(name, params) {
            return _this._callFunction(name, params);
          },
          cellValue: function cellValue2(value) {
            return _this._callCellValue(value);
          },
          rangeValue: function rangeValue(start, end) {
            return _this._callRangeValue(start, end);
          }
        };
        _this.variables = /* @__PURE__ */ Object.create(null);
        _this.functions = /* @__PURE__ */ Object.create(null);
        _this.options = /* @__PURE__ */ Object.create(null);
        _this.setVariable("TRUE", true).setVariable("FALSE", false).setVariable("NULL", null);
        return _this;
      }
      _createClass(Parser3, [{
        key: "parse",
        value: function parse2(expression, options) {
          var result = null;
          var error2 = null;
          this.options = options;
          try {
            if (expression === "") {
              result = "";
            } else {
              result = this.parser.parse(expression);
            }
          } catch (ex) {
            var message = (0, _error["default"])(ex.message);
            if (message) {
              error2 = message;
            } else {
              error2 = (0, _error["default"])(_error.ERROR);
            }
          }
          if (result instanceof Error) {
            error2 = (0, _error["default"])(result.message) || (0, _error["default"])(_error.ERROR);
            result = null;
          }
          return {
            error: error2,
            result
          };
        }
        /**
         * Set predefined variable name which can be visible while parsing formula expression.
         *
         * @param {String} name Variable name.
         * @param {*} value Variable value.
         * @returns {Parser}
         */
      }, {
        key: "setVariable",
        value: function setVariable(name, value) {
          this.variables[name] = value;
          return this;
        }
        /**
         * Get variable name.
         *
         * @param {String} name Variable name.
         * @returns {*}
         */
      }, {
        key: "getVariable",
        value: function getVariable(name) {
          return this.variables[name];
        }
        /**
         * Retrieve variable value by its name.
         *
         * @param name Variable name.
         * @returns {*}
         * @private
         */
      }, {
        key: "_callVariable",
        value: function _callVariable(name) {
          var value = this.getVariable(name);
          this.emit("callVariable", name, function(newValue) {
            if (newValue !== void 0) {
              value = newValue;
            }
          });
          if (value === void 0) {
            throw Error(_error.ERROR_NAME);
          }
          return value;
        }
        /**
         * Set custom function which can be visible while parsing formula expression.
         *
         * @param {String} name Custom function name.
         * @param {Function} fn Custom function.
         * @returns {Parser}
         */
      }, {
        key: "setFunction",
        value: function setFunction(name, fn) {
          this.functions[name] = fn;
          return this;
        }
        /**
         * Get custom function.
         *
         * @param {String} name Custom function name.
         * @returns {*}
         */
      }, {
        key: "getFunction",
        value: function getFunction(name) {
          return this.functions[name];
        }
        /**
         * Call function with provided params.
         *
         * @param name Function name.
         * @param params Function params.
         * @returns {*}
         * @private
         */
      }, {
        key: "_callFunction",
        value: function _callFunction(name) {
          var params = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : [];
          var fn = this.getFunction(name);
          var value;
          if (fn) {
            value = fn(params);
          }
          this.emit("callFunction", name, params, function(newValue) {
            if (newValue !== void 0) {
              value = newValue;
            }
          });
          return value === void 0 ? (0, _evaluateByOperator["default"])(name, params) : value;
        }
        /**
         * Retrieve value by its label (`B3`, `B$3`, `B$3`, `$B$3`).
         *
         * @param {String} label Coordinates.
         * @returns {*}
         * @private
         */
      }, {
        key: "_callCellValue",
        value: function _callCellValue(label) {
          var _extractLabel = (0, _cell.extractLabel)(label), _extractLabel2 = _slicedToArray4(_extractLabel, 3), row = _extractLabel2[0], column = _extractLabel2[1], sheetName = _extractLabel2[2];
          if ((column === null || column === void 0 ? void 0 : column.index) === -1) {
            if (row.isAbsolute || column.isAbsolute) {
              throw Error(_error.ERROR_NAME);
            }
            return row.index + 1;
          } else if ((row === null || row === void 0 ? void 0 : row.index) === -1) {
            throw Error(_error.ERROR_NAME);
          }
          var value = void 0;
          this.emit("callCellValue", {
            label,
            row,
            column,
            sheetName
          }, this.options, function(_value) {
            value = _value;
          });
          return value;
        }
        /**
         * Retrieve value by its label (`B3:A1`, `B$3:A1`, `B$3:$A1`, `$B$3:A$1`).
         *
         * @param {String} startLabel Coordinates of the first cell.
         * @param {String} endLabel Coordinates of the last cell.
         * @returns {Array} Returns an array of mixed values.
         * @private
         */
      }, {
        key: "_callRangeValue",
        value: function _callRangeValue(startLabel, endLabel) {
          var _extractLabel3 = (0, _cell.extractLabel)(startLabel), _extractLabel4 = _slicedToArray4(_extractLabel3, 3), startRow = _extractLabel4[0], startColumn = _extractLabel4[1], startSheetName = _extractLabel4[2];
          var _extractLabel5 = (0, _cell.extractLabel)(endLabel), _extractLabel6 = _slicedToArray4(_extractLabel5, 3), endRow = _extractLabel6[0], endColumn = _extractLabel6[1], endSheetName = _extractLabel6[2];
          if (endSheetName != null && startSheetName != endSheetName) {
            throw Error(_error.ERROR_VALUE);
          }
          var startCell = {};
          var endCell = {};
          startCell.sheetName = startSheetName;
          if (startRow.index <= endRow.index) {
            startCell.row = startRow;
            endCell.row = endRow;
          } else {
            startCell.row = endRow;
            endCell.row = startRow;
          }
          if (startColumn.index <= endColumn.index) {
            startCell.column = startColumn;
            endCell.column = endColumn;
          } else {
            startCell.column = endColumn;
            endCell.column = startColumn;
          }
          startCell.label = (0, _cell.toLabel)(startCell.row, startCell.column);
          endCell.label = (0, _cell.toLabel)(endCell.row, endCell.column);
          var value = [];
          this.emit("callRangeValue", startCell, endCell, this.options, function() {
            var _value = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : [];
            value = _value;
          });
          return value;
        }
        /**
         * Try to throw error by its name.
         *
         * @param {String} errorName Error name.
         * @returns {String}
         * @private
         */
      }, {
        key: "_throwError",
        value: function _throwError(errorName) {
          if ((0, _error.isValidStrict)(errorName)) {
            throw Error(errorName);
          }
          throw Error(_error.ERROR);
        }
      }]);
      return Parser3;
    })(_tinyEmitter["default"]);
    var _default2 = Parser2;
    exports["default"] = _default2;
  }
});

// ../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/index.js
var require_lib = __commonJS({
  "../../../../node_modules/.pnpm/@fortune-sheet+formula-pars_ba9ef75e7f6e0a852be9c4ad800e383d/node_modules/@fortune-sheet/formula-parser/lib/index.js"(exports) {
    "use strict";
    function _typeof6(obj) {
      "@babel/helpers - typeof";
      return _typeof6 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(obj2) {
        return typeof obj2;
      } : function(obj2) {
        return obj2 && "function" == typeof Symbol && obj2.constructor === Symbol && obj2 !== Symbol.prototype ? "symbol" : typeof obj2;
      }, _typeof6(obj);
    }
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    Object.defineProperty(exports, "ERROR", {
      enumerable: true,
      get: function get() {
        return _error.ERROR;
      }
    });
    Object.defineProperty(exports, "ERROR_DIV_ZERO", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_DIV_ZERO;
      }
    });
    Object.defineProperty(exports, "ERROR_NAME", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_NAME;
      }
    });
    Object.defineProperty(exports, "ERROR_NOT_AVAILABLE", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_NOT_AVAILABLE;
      }
    });
    Object.defineProperty(exports, "ERROR_NULL", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_NULL;
      }
    });
    Object.defineProperty(exports, "ERROR_NUM", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_NUM;
      }
    });
    Object.defineProperty(exports, "ERROR_REF", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_REF;
      }
    });
    Object.defineProperty(exports, "ERROR_VALUE", {
      enumerable: true,
      get: function get() {
        return _error.ERROR_VALUE;
      }
    });
    Object.defineProperty(exports, "Parser", {
      enumerable: true,
      get: function get() {
        return _parser["default"];
      }
    });
    Object.defineProperty(exports, "SUPPORTED_FORMULAS", {
      enumerable: true,
      get: function get() {
        return _supportedFormulas["default"];
      }
    });
    Object.defineProperty(exports, "columnIndexToLabel", {
      enumerable: true,
      get: function get() {
        return _cell.columnIndexToLabel;
      }
    });
    Object.defineProperty(exports, "columnLabelToIndex", {
      enumerable: true,
      get: function get() {
        return _cell.columnLabelToIndex;
      }
    });
    Object.defineProperty(exports, "error", {
      enumerable: true,
      get: function get() {
        return _error["default"];
      }
    });
    Object.defineProperty(exports, "extractLabel", {
      enumerable: true,
      get: function get() {
        return _cell.extractLabel;
      }
    });
    Object.defineProperty(exports, "rowIndexToLabel", {
      enumerable: true,
      get: function get() {
        return _cell.rowIndexToLabel;
      }
    });
    Object.defineProperty(exports, "rowLabelToIndex", {
      enumerable: true,
      get: function get() {
        return _cell.rowLabelToIndex;
      }
    });
    Object.defineProperty(exports, "toLabel", {
      enumerable: true,
      get: function get() {
        return _cell.toLabel;
      }
    });
    var _parser = _interopRequireDefault(require_parser());
    var _supportedFormulas = _interopRequireDefault(require_supported_formulas());
    var _error = _interopRequireWildcard(require_error());
    var _cell = require_cell();
    function _getRequireWildcardCache(nodeInterop) {
      if (typeof WeakMap !== "function") return null;
      var cacheBabelInterop = /* @__PURE__ */ new WeakMap();
      var cacheNodeInterop = /* @__PURE__ */ new WeakMap();
      return (_getRequireWildcardCache = function _getRequireWildcardCache2(nodeInterop2) {
        return nodeInterop2 ? cacheNodeInterop : cacheBabelInterop;
      })(nodeInterop);
    }
    function _interopRequireWildcard(obj, nodeInterop) {
      if (!nodeInterop && obj && obj.__esModule) {
        return obj;
      }
      if (obj === null || _typeof6(obj) !== "object" && typeof obj !== "function") {
        return { "default": obj };
      }
      var cache = _getRequireWildcardCache(nodeInterop);
      if (cache && cache.has(obj)) {
        return cache.get(obj);
      }
      var newObj = {};
      var hasPropertyDescriptor = Object.defineProperty && Object.getOwnPropertyDescriptor;
      for (var key in obj) {
        if (key !== "default" && Object.prototype.hasOwnProperty.call(obj, key)) {
          var desc = hasPropertyDescriptor ? Object.getOwnPropertyDescriptor(obj, key) : null;
          if (desc && (desc.get || desc.set)) {
            Object.defineProperty(newObj, key, desc);
          } else {
            newObj[key] = obj[key];
          }
        }
      }
      newObj["default"] = obj;
      if (cache) {
        cache.set(obj, newObj);
      }
      return newObj;
    }
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
  }
});

// src/bootstrap/workbook-export-worker.ts
import { parentPort } from "node:worker_threads";

// src/infrastructure/platform/index.ts
import { DatabaseSync } from "node:sqlite";

// src/infrastructure/platform/managed-service-protocol.ts
var identityRoute = "/studio-private/runtime";
var panelRoute = identityRoute + "/panel";
var handoffRoute = identityRoute + "/handoff";

// src/infrastructure/platform/mcp-files.ts
import { constants } from "node:fs";
import { platform } from "node:os";
var assetFileLimit = 20 * 1024 * 1024;
var windows = platform() === "win32";
var readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

// src/infrastructure/platform/png-renderer/index.ts
var maxStaticMarkup = 32 * 1024 * 1024;

// src/infrastructure/platform/svg-preview/index.ts
import { platform as platform2, release } from "node:os";

// src/infrastructure/platform/svg-preview/files.ts
var maximumPngBytes = 512 * 1024;
var maximumCacheBytes = 256 * 1024 * 1024;

// src/infrastructure/platform/svg-preview/index.ts
var namespace = JSON.stringify(["svg-preview-1", platform2(), release()]);

// src/modules/workbooks/domain/model.ts
var maxWorkbookRows = 1e4;
var maxWorkbookColumns = 128;

// src/modules/workbooks/domain/layout.ts
var structuredFields = ["config", "frozen", "dataVerification", "filter", "filter_select"];
var listFields = [
  "celldata",
  "luckysheet_conditionformat_save",
  "luckysheet_alternateformat_save"
];
var numberFields = ["defaultRowHeight", "defaultColWidth", "zoomRatio"];
var fieldNames = /* @__PURE__ */ new Set([...structuredFields, ...listFields, ...numberFields, "showGridLines"]);

// src/modules/workbooks/domain/batch.ts
var maximumRow = maxWorkbookRows + 1;

// src/modules/workbooks/domain/formula.ts
var import_formula_parser = __toESM(require_lib(), 1);

// src/modules/workbooks/domain/find.ts
var rowSpan = maxWorkbookColumns;
var sheetSpan = (maxWorkbookRows + 1) * rowSpan;
var workbookFindDefaultRange = {
  startRow: 0,
  endRow: maxWorkbookRows,
  startColumn: 0,
  endColumn: maxWorkbookColumns - 1
};

// src/modules/workbooks/domain/index.ts
var maximumSnapshotBytes = 8 * 1024 * 1024;

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/util.js
var util_exports = {};
__export(util_exports, {
  BIGINT_FORMAT_RANGES: () => BIGINT_FORMAT_RANGES,
  CONSTANT_CATCH: () => CONSTANT_CATCH,
  Class: () => Class,
  NUMBER_FORMAT_RANGES: () => NUMBER_FORMAT_RANGES,
  aborted: () => aborted,
  allowsEval: () => allowsEval,
  assert: () => assert,
  assertEqual: () => assertEqual,
  assertIs: () => assertIs,
  assertNever: () => assertNever,
  assertNotEqual: () => assertNotEqual,
  assignProp: () => assignProp,
  attachSchema: () => attachSchema,
  base64ToUint8Array: () => base64ToUint8Array,
  base64urlToUint8Array: () => base64urlToUint8Array,
  cached: () => cached,
  captureStackTrace: () => captureStackTrace,
  cleanEnum: () => cleanEnum,
  cleanRegex: () => cleanRegex,
  clone: () => clone,
  cloneDef: () => cloneDef,
  codePointLength: () => codePointLength,
  constantCatch: () => constantCatch,
  createTransparentProxy: () => createTransparentProxy,
  defineLazy: () => defineLazy,
  defineLazyInternal: () => defineLazyInternal,
  derived: () => derived,
  esc: () => esc,
  escapeRegex: () => escapeRegex,
  explicitlyAborted: () => explicitlyAborted,
  extend: () => extend,
  finalizeIssue: () => finalizeIssue,
  floatSafeRemainder: () => floatSafeRemainder,
  getElementAtPath: () => getElementAtPath,
  getEnumValues: () => getEnumValues,
  getLengthableOrigin: () => getLengthableOrigin,
  getParsedType: () => getParsedType,
  getSizableOrigin: () => getSizableOrigin,
  hexToUint8Array: () => hexToUint8Array,
  hide: () => hide,
  installLazyProp: () => installLazyProp,
  isObject: () => isObject,
  isPlainObject: () => isPlainObject,
  issue: () => issue,
  joinValues: () => joinValues,
  jsonStringifyReplacer: () => jsonStringifyReplacer,
  members: () => members,
  merge: () => merge,
  mergeDefs: () => mergeDefs,
  normalizeParams: () => normalizeParams,
  nullish: () => nullish,
  numKeys: () => numKeys,
  objectClone: () => objectClone,
  omit: () => omit,
  optionalKeys: () => optionalKeys,
  own: () => own,
  parsedType: () => parsedType,
  partial: () => partial,
  pick: () => pick,
  prefixIssues: () => prefixIssues,
  primitiveTypes: () => primitiveTypes,
  promiseAllObject: () => promiseAllObject,
  propertyKeyTypes: () => propertyKeyTypes,
  randomString: () => randomString,
  rawShape: () => rawShape,
  required: () => required,
  safeExtend: () => safeExtend,
  shallowClone: () => shallowClone,
  sizeCaps: () => sizeCaps,
  slugify: () => slugify,
  stringifyPrimitive: () => stringifyPrimitive,
  toZod: () => toZod,
  uint8ArrayToBase64: () => uint8ArrayToBase64,
  uint8ArrayToBase64url: () => uint8ArrayToBase64url,
  uint8ArrayToHex: () => uint8ArrayToHex,
  unwrapMessage: () => unwrapMessage
});
function assertEqual(val) {
  return val;
}
function assertNotEqual(val) {
  return val;
}
function toZod() {
  return (schema) => schema;
}
function assertIs(_arg) {
}
function assertNever(_x) {
  throw new Error("Unexpected value in exhaustive check");
}
function assert(_) {
}
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array2, separator = "|") {
  return array2.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
var Cached = class {
  constructor(getter) {
    this._getter = getter;
    this._value = void 0;
  }
  get value() {
    const getter = this._getter;
    if (getter !== void 0) {
      this._value = getter();
      this._getter = void 0;
    }
    return this._value;
  }
};
function cached(getter) {
  return new Cached(getter);
}
function nullish(input) {
  return input === null || input === void 0;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object2, key, getter) {
  let value = void 0;
  Object.defineProperty(object2, key, {
    get() {
      if (value === EVALUATING) {
        return void 0;
      }
      if (value === void 0) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object2, key, {
        value: v
        // configurable: true,
      });
    },
    configurable: true
  });
}
function objectClone(obj) {
  return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function cloneDef(schema) {
  return mergeDefs(schema._zod.def);
}
function getElementAtPath(obj, path2) {
  if (!path2)
    return obj;
  return path2.reduce((acc, key) => acc?.[key], obj);
}
function promiseAllObject(promisesObj) {
  const keys = Object.keys(promisesObj);
  const promises = keys.map((key) => promisesObj[key]);
  return Promise.all(promises).then((results) => {
    const resolvedObj = {};
    for (let i2 = 0; i2 < keys.length; i2++) {
      resolvedObj[keys[i2]] = results[i2];
    }
    return resolvedObj;
  });
}
function randomString(length = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let str = "";
  for (let i2 = 0; i2 < length; i2++) {
    str += chars[Math.floor(Math.random() * chars.length)];
  }
  return str;
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === void 0)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
function numKeys(data) {
  let keyCount = 0;
  for (const key in data) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      keyCount++;
    }
  }
  return keyCount;
}
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return "undefined";
    case "string":
      return "string";
    case "number":
      return Number.isNaN(data) ? "nan" : "number";
    case "boolean":
      return "boolean";
    case "function":
      return "function";
    case "bigint":
      return "bigint";
    case "symbol":
      return "symbol";
    case "object":
      if (Array.isArray(data)) {
        return "array";
      }
      if (data === null) {
        return "null";
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return "promise";
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return "map";
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return "set";
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return "date";
      }
      if (typeof File !== "undefined" && data instanceof File) {
        return "file";
      }
      return "object";
    default:
      throw new Error(`Unknown data type: ${t}`);
  }
};
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
var primitiveTypes = /* @__PURE__ */ new Set([
  "string",
  "number",
  "bigint",
  "boolean",
  "symbol",
  "undefined"
]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== void 0) {
    if (params?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function createTransparentProxy(getter) {
  let target;
  return new Proxy({}, {
    get(_, prop, receiver) {
      target ?? (target = getter());
      return Reflect.get(target, prop, receiver);
    },
    set(_, prop, value, receiver) {
      target ?? (target = getter());
      return Reflect.set(target, prop, value, receiver);
    },
    has(_, prop) {
      target ?? (target = getter());
      return Reflect.has(target, prop);
    },
    deleteProperty(_, prop) {
      target ?? (target = getter());
      return Reflect.deleteProperty(target, prop);
    },
    ownKeys(_) {
      target ?? (target = getter());
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(_, prop) {
      target ?? (target = getter());
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    defineProperty(_, prop, descriptor) {
      target ?? (target = getter());
      return Reflect.defineProperty(target, prop, descriptor);
    }
  });
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class2, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class2 && ((value, key) => selected && !selected.has(key) ? value : new Class2({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class2, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => (
    // overwrite with non-optional
    selected && !selected.has(key) ? value : new Class2({ type: "nonoptional", innerType: value })
  ));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x2, startIndex = 0) {
  if (x2.aborted === true)
    return true;
  for (let i2 = startIndex; i2 < x2.issues.length; i2++) {
    if (x2.issues[i2]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x2, startIndex = 0) {
  if (x2.aborted === true)
    return true;
  for (let i2 = startIndex; i2 < x2.issues.length; i2++) {
    if (x2.issues[i2]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path2, issues) {
  return issues.map((iss) => {
    var _a4;
    (_a4 = iss).path ?? (_a4.path = []);
    iss.path.unshift(path2);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch2 of defChecks ?? []) {
    const d = ch2._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch2]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a4;
  for (let i2 = start; i2 < issues.length; i2++) {
    (_a4 = issues[i2]).schema ?? (_a4.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config2) {
  var _a4;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a4 = iss).schema ?? (_a4.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config2.customError?.(iss)) ?? unwrapMessage(config2.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
function getSizableOrigin(input) {
  if (input instanceof Set)
    return "set";
  if (input instanceof Map)
    return "map";
  if (input instanceof File)
    return "file";
  return "unknown";
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
  const units = str.length;
  if (!highSurrogate.test(str))
    return units;
  let count = units;
  for (let i2 = 0; i2 < units - 1; i2++) {
    if ((str.charCodeAt(i2) & 64512) === 55296 && (str.charCodeAt(i2 + 1) & 64512) === 56320) {
      count--;
      i2++;
    }
  }
  return count;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}
function cleanEnum(obj) {
  return Object.entries(obj).filter(([k, _]) => {
    return Number.isNaN(Number.parseInt(k, 10));
  }).map((el) => el[1]);
}
function base64ToUint8Array(base642) {
  const binaryString = atob(base642);
  const bytes = new Uint8Array(binaryString.length);
  for (let i2 = 0; i2 < binaryString.length; i2++) {
    bytes[i2] = binaryString.charCodeAt(i2);
  }
  return bytes;
}
function uint8ArrayToBase64(bytes) {
  let binaryString = "";
  for (let i2 = 0; i2 < bytes.length; i2++) {
    binaryString += String.fromCharCode(bytes[i2]);
  }
  return btoa(binaryString);
}
function base64urlToUint8Array(base64url2) {
  const base642 = base64url2.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - base642.length % 4) % 4);
  return base64ToUint8Array(base642 + padding);
}
function uint8ArrayToBase64url(bytes) {
  return uint8ArrayToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function hexToUint8Array(hex) {
  const cleanHex = hex.replace(/^0x/, "");
  if (cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i2 = 0; i2 < cleanHex.length; i2 += 2) {
    bytes[i2 / 2] = Number.parseInt(cleanHex.slice(i2, i2 + 2), 16);
  }
  return bytes;
}
function uint8ArrayToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
var Class = class {
  constructor(..._args) {
  }
};
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
// @__NO_SIDE_EFFECTS__
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? void 0 : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return void 0;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = void 0;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err2) {
        delete this[key];
        broke = broke || outer;
        throw err2;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: void 0 };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/core.js
var _a;
var _zodDesc = { value: void 0, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition();
      }
      try {
        return new Definition();
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition();
}
// @__NO_SIDE_EFFECTS__
function $constructor(name, initializer3, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = /* @__PURE__ */ new Set();
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized = protoMembers && /* @__PURE__ */ new WeakSet();
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = void 0;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer3(inst, def);
    if (initialized) {
      const own2 = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own2;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own2;
      if (!initialized.has(target)) {
        initialized.add(target);
        members(target, protoMembers);
      }
    }
    const proto2 = _.prototype;
    for (const k in proto2) {
      if (!Object.prototype.hasOwnProperty.call(proto2, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto2[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;
  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = void 0;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $ZodAsyncError = class extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
};
var $ZodEncodeError = class extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
};
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: void 0, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = void 0;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, void 0, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error2.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error3, path2 = []) => {
    for (const issue2 of error3.issues) {
      if (issue2.code === "invalid_union" && issue2.errors.length) {
        issue2.errors.map((issues) => processError({ issues }, [...path2, ...issue2.path]));
      } else if (issue2.code === "invalid_key") {
        processError({ issues: issue2.issues }, [...path2, ...issue2.path]);
      } else if (issue2.code === "invalid_element") {
        processError({ issues: issue2.issues }, [...path2, ...issue2.path]);
      } else {
        const fullpath = [...path2, ...issue2.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue2));
        } else {
          let curr = fieldErrors;
          let i2 = 0;
          while (i2 < fullpath.length) {
            const el = fullpath[i2];
            const terminal = i2 === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue2));
              i2++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node2 = curr[el];
            if (terminal) {
              node2._errors.push(mapper(issue2));
            }
            curr = node2;
            i2++;
          }
        }
      }
    }
  };
  processError(error2);
  return fieldErrors;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError();
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
function failure(Err, issues, ctx) {
  let error2;
  return {
    success: false,
    get error() {
      if (!error2) {
        error2 = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = void 0;
        ctx = void 0;
      }
      return error2;
    },
    set error(e) {
      error2 = e;
      issues = void 0;
      ctx = void 0;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = ((schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== void 0) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === void 0)
      return false;
  }
  return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse2 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse2(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse2 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse2(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync2(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync2(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version2) => {
  if (!version2)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version2}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a4;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a4 = inst._zod).onattach ?? (_a4.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== void 0;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? (
      // `value % 0n` throws, and nothing is a multiple of zero — the number branch already fails this way via NaN
      def.value !== BigInt(0) && payload.value % def.value === BigInt(0)
    ) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a4;
  $ZodCheck.init(inst, def);
  (_a4 = inst._zod.def).when ?? (_a4.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units > def.maximum ? codePointLength(input) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a4;
  $ZodCheck.init(inst, def);
  (_a4 = inst._zod.def).when ?? (_a4.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a4;
  $ZodCheck.init(inst, def);
  (_a4 = inst._zod.def).when ?? (_a4.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a4, _b2;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a4 = inst._zod).check ?? (_a4.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b2 = inst._zod).check ?? (_b2.check = () => {
    });
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/doc.js
var Doc = class {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  // the compiler catches a child's throw and keeps writing into this doc, so the indent has to unwind with it
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split("\n").filter((x2) => x2);
    const minIndent = Math.min(...lines.map((x2) => x2.length - x2.trimStart().length));
    const dedented = lines.map((x2) => x2.slice(minIndent)).map((x2) => " ".repeat(this.indent * 2) + x2);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join("\n")}
};`);
    return factory(...Object.values(this.closed));
  }
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a4;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch2 of checks) {
    for (const fn of ch2._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a4 = inst._zod).deferred ?? (_a4.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks2, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch2 of checks2) {
        if (ch2._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch2._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch2._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError();
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return checkResult.then((checkResult2) => inst._zod.parse(checkResult2, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary2) => {
            return handleCanaryResult(canary2, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return result.then((result2) => runChecks(result2, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {
      }
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_2) {
      }
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === void 0)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);
      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base642 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base642.padEnd(Math.ceil(base642.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : void 0 : void 0;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse2 = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch2] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch2._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch2._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse2(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i2 = 0; i2 < input.length; i2++) {
      const item = input[i2];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result2) => handleArrayResult(result2, payload, i2)));
      } else {
        handleArrayResult(result, payload, i2);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  const isPresent = key in input;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== void 0 && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === void 0) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [key]
      });
    }
    return;
  }
  if (result.value === void 0) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = void 0;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, /* @__PURE__ */ new Set());
        }
        for (const v of field.values)
          propValues[key].add(v);
        if (field.optin !== void 0)
          propValues[key].add(void 0);
      }
    }
    return propValues;
  });
  const isObject3 = isObject;
  const catchall = def.catchall;
  let value;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject3(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo2 = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo: memo2, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = /* @__PURE__ */ Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo2 ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== void 0;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject3 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject3(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return void 0;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results2) => {
      return handleUnionResults(results2, payload, inst, ctx);
    });
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left2, right2]) => {
        return handleIntersectionResults(payload, left2, right2);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = /* @__PURE__ */ new Map();
  let unrecIssue;
  const keyIssues = /* @__PURE__ */ new Map();
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError();
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? void 0 : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === void 0) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result2) => handleOptionalResult(payload, result2));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleDefaultResult(result2, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === void 0) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x2) => x2 !== void 0)) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleNonOptionalResult(result2, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === void 0) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleCatchResult(payload, result2, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right2) => handlePipeResult(right2, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left2) => handlePipeResult(left2, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r2) => handleRefineResult(r2, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      // incorporates params.error into issue reporting
      path: [...inst._zod.def.path ?? []],
      // incorporates params.error into issue reporting
      continue: !inst._zod.def.abort
      // params: inst._zod.def.params,
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
};
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap();
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve) {
  const cached2 = recursive.get(inst);
  if (cached2 !== void 0)
    return cached2 ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge2 = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge2(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    // `$ZodLazy` caches its inner on the def, so a resolved edge is followed exactly
    case "lazy": {
      const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : void 0);
      merge2(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    // a leaf by choice: `parts` are regex fragments, not data positions
    case "template_literal":
    // leaves
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      kind;
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = /* @__PURE__ */ new WeakMap();
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = void 0;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open.push(entry);
    return empty;
  },
  guard(inst) {
    var _a4;
    (_a4 = inst._zod).deferred ?? (_a4.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError();
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a4;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a4 = inst._zod).deferred ?? (_a4.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === void 0) {
          const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input = payload.value;
        if (!isRef(input))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: /* @__PURE__ */ new WeakMap(), backEdges: void 0 };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open.length;
        const result = base(payload, ctx);
        handoff = void 0;
        const entry = open.length > depth ? open.pop() : void 0;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    // Compatibility: "nan" -> "NaN" for display
    nan: "NaN"
    // All other type names omitted - they fall back to raw values via ?? operator
  };
  function getTypeName(type, input) {
    if (type === "number" && typeof input === "number" && !Number.isFinite(input)) {
      return String(input);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue2) => {
    switch (issue2.code) {
      case "invalid_type": {
        const expected = getTypeName(issue2.expected);
        const receivedType = parsedType(issue2.input);
        const received = getTypeName(receivedType, issue2.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue2.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue2.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue2.values, "|")}`;
      case "too_big": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? "<=" : "<";
        const sizing = getSizing(issue2.origin);
        if (sizing)
          return `Too big: expected ${issue2.origin ?? "value"} to have ${adj}${issue2.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue2.origin ?? "value"} to be ${adj}${issue2.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? ">=" : ">";
        const sizing = getSizing(issue2.origin);
        if (sizing) {
          return `Too small: expected ${issue2.origin} to have ${adj}${issue2.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue2.origin} to be ${adj}${issue2.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue2;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue2.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue2.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue2.keys.length > 1 ? "s" : ""}: ${joinValues(issue2.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue2.origin}`;
      case "invalid_union":
        if (issue2.options && Array.isArray(issue2.options) && issue2.options.length > 0) {
          const opts = issue2.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue2.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue2.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/registries.js
var _a2;
var $ZodRegistry = class {
  constructor() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
  }
  add(schema, ..._meta) {
    const meta2 = _meta[0];
    this._map.set(schema, meta2);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.set(meta2.id, schema);
    }
    return this;
  }
  clear() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
    return this;
  }
  remove(schema) {
    const meta2 = this._map.get(schema);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.delete(meta2.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : void 0;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
};
function registry() {
  return new $ZodRegistry();
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class2, params) {
  return new Class2(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _email(Class2, params) {
  return new Class2({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _guid(Class2, params) {
  return new Class2({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _url(Class2, params) {
  return new Class2({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _emoji2(Class2, params) {
  return new Class2({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class2, params) {
  return new Class2({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _xid(Class2, params) {
  return new Class2({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _e164(Class2, params) {
  return new Class2({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class2, params) {
  return new Class2({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class2, params) {
  return new Class2({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class2, params) {
  return new Class2({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _number(Class2, params) {
  return new Class2(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _int(Class2, params) {
  return new Class2({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class2, params) {
  return new Class2({
    type: "boolean",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class2) {
  return new Class2({
    type: "unknown"
  });
}
// @__NO_SIDE_EFFECTS__
function _never(Class2, params) {
  return new Class2({
    type: "never",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
  const ch2 = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch2;
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
// @__NO_SIDE_EFFECTS__
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
  return /* @__PURE__ */ _overwrite((input) => input.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
  return /* @__PURE__ */ _overwrite((input) => input.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
  return /* @__PURE__ */ _overwrite((input) => slugify(input));
}
// @__NO_SIDE_EFFECTS__
function _array(Class2, element, params) {
  return new Class2({
    type: "array",
    element,
    // get element() {
    //   return element;
    // },
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _custom(Class2, fn, _params) {
  const norm = normalizeParams(_params);
  norm.abort ?? (norm.abort = true);
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...norm
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _refine(Class2, fn, _params) {
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
  const ch2 = /* @__PURE__ */ _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch2._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch2);
        _issue.continue ?? (_issue.continue = !ch2._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch2;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
  const ch2 = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch2._zod.check = fn;
  return ch2;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {
    }),
    io: params?.io ?? "output",
    counter: 0,
    seen: /* @__PURE__ */ new Map(),
    sharedDefsExtractedFor: void 0,
    sharedEmitDoneFor: void 0,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? void 0
  };
}
function handleUnrepresentable(schema, ctx, json, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === void 0 || result === "throw")
    throw new Error(message);
  Object.assign(json, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a4;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: void 0, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = void 0;
  ctx.sharedEmitDoneFor = void 0;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta2 = ctx.metadataRegistry.get(schema);
  if (meta2)
    assignProps(result.schema, meta2);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a4 = result.schema).default ?? (_a4.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id2) => id2);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema2 = seen.schema;
    for (const key in schema2) {
      delete schema2[key];
    }
    schema2.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = /* @__PURE__ */ new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members2) {
  const objects = [];
  for (const member of members2) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required2 = /* @__PURE__ */ new Set();
  for (const object2 of objects) {
    for (const key in object2.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === void 0)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object2.required ?? [])
      required2.add(key);
  }
  const folded = { type: "object", properties };
  if (required2.size)
    folded.required = [...required2];
  if (objects.every((object2) => object2.additionalProperties === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object2 of objects) {
      const constraint = undeclaredConstraint(object2);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded.additionalProperties = { allOf: constraints };
  }
  return folded;
}
function foldIntersection(json) {
  const allOf = json.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded = null;
  if (!unions.length) {
    folded = foldObjects(allOf);
  } else {
    const union2 = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union2[k]));
    if (Object.keys(union2).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union2);
    const branches = union2[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded = { [keyword]: branches };
  }
  if (!folded)
    return;
  delete json.allOf;
  assignProps(json, folded);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema2 = seen.def ?? seen.schema;
    const _cached = { ...schema2 };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema2.allOf = schema2.allOf ?? [];
        schema2.allOf.push(refSchema);
      } else {
        assignProps(schema2, refSchema);
      }
      assignProps(schema2, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema2[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema2[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema2.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema2) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema2[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema2,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = /* @__PURE__ */ new Map();
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json);
          else
            carriers.set(allOf, [json]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json of carriers.get(allOf) ?? [])
          foldIntersection(json);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {
  } else {
  }
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== void 0 && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {
  } else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === void 0 || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === void 0 || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch2 of list)
    contributors[ch2._zod.def.check]?.(agg, ch2._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== void 0)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== void 0)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== void 0)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== void 0)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== void 0)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== void 0) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
  // do not set
};
var exactPatterns = /* @__PURE__ */ new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time" || laxFormat) {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = /* @__PURE__ */ new Set();
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== void 0)
      json.multipleOf = first;
    if (rest.length)
      json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {
};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var customProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json.type = "object";
  json.properties = {};
  for (const key in shape) {
    assignProp(json.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field) === void 0 : field._zod.optout === void 0) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x2, i2) => processSchema(x2, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i2]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
  ctx.intersections.push(allOf);
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = /* @__PURE__ */ Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json.default = value;
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json._prefault = value;
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(void 0);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue2) => {
    self.issues.push(issue2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues2) => {
    self.issues.push(...issues2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, void 0, {
  Parent: Error
});

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/parse.js
var parse = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(util_exports.mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch2) => typeof ch2 === "function" ? { _zod: { check: ch2, def: { check: "custom" }, onattach: [] } } : ch2)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta2) {
    reg.add(this, meta2);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(void 0).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  // Overrides core's `~standard` to add `jsonSchema`. Must stay a prototype entry: redefining it per instance demotes instances to dictionary mode.
  get "~standard"() {
    return util_exports.hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    util_exports.own(this, "~standard", value);
  },
  parse: function _parse2(data, params) {
    return parse(this, data, params, { callee: _parse2 });
  },
  parseAsync: async function _parseAsync2(data, params) {
    return await parseAsync(this, data, params, { callee: _parseAsync2 });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  // `spa` is an alias: same function object as `safeParseAsync`, as before.
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    util_exports.own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode2(data, params) {
    return encode(this, data, params, { callee: _encode2 });
  },
  decode: function _decode2(data, params) {
    return decode(this, data, params, { callee: _decode2 });
  },
  encodeAsync: async function _encodeAsync2(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync2 });
  },
  decodeAsync: async function _decodeAsync2(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync2 });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  // Reads through to the registry on every access, so it must not cache.
  get description() {
    return globalRegistry.get(this)?.description;
  },
  // No setter: `schema._def = x` throws, as it did when `_def` was a non-writable own property.
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor(
  "_ZodString",
  (inst, def) => {
    $ZodString.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
  },
  /* @__PURE__ */ util_exports.derived({
    format: (inst) => aggregateChecks(inst).format ?? null,
    minLength: (inst) => aggregateChecks(inst).minimum ?? null,
    maxLength: (inst) => aggregateChecks(inst).maximum ?? null
  }, {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  })
);
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor(
  "ZodNumber",
  (inst, def) => {
    $ZodNumber.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
    inst.isFinite = true;
  },
  /* @__PURE__ */ util_exports.derived({
    minValue: (inst) => {
      const { minimum, exclusiveMinimum } = aggregateChecks(inst);
      return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
    },
    maxValue: (inst) => {
      const { maximum, exclusiveMaximum } = aggregateChecks(inst);
      return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
    },
    isInt: (inst) => {
      const { isInt, multipleOf } = aggregateChecks(inst);
      return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
    },
    format: (inst) => aggregateChecks(inst).format ?? null
  }, {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  })
);
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  util_exports.installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: void 0 }));
  },
  extend(incoming) {
    return util_exports.extend(this, incoming);
  },
  safeExtend(incoming) {
    return util_exports.safeExtend(this, incoming);
  },
  merge(other) {
    return util_exports.merge(this, other);
  },
  pick(mask) {
    return util_exports.pick(this, mask);
  },
  omit(mask) {
    return util_exports.omit(this, mask);
  },
  partial(...args) {
    return util_exports.partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return util_exports.partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return util_exports.required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...util_exports.normalizeParams(params)
  };
  return new ZodObject(def);
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...util_exports.normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...util_exports.normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(util_exports.issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(util_exports.issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : util_exports.constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
    // ...util.normalizeParams(params),
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function custom(fn, _params) {
  return _custom(ZodCustom, fn ?? (() => true), _params);
}
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}

// src/infrastructure/adapters/library-placement/schema.ts
var defaultTagColor = "#64748B";
var tagColorColumn = "color TEXT NOT NULL DEFAULT '" + defaultTagColor + "'";
var workPurposesSchema = `
  CREATE TABLE IF NOT EXISTS catalog_work_purposes (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, purpose_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('board','htmlPage','workbook','document')), work_id TEXT NOT NULL,
    PRIMARY KEY(actor_id,project_id,purpose_id,kind,work_id),
    FOREIGN KEY(actor_id,project_id,purpose_id) REFERENCES catalog_purposes(actor_id,project_id,purpose_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS work_purposes_by_project_work
    ON catalog_work_purposes(actor_id,kind,work_id,project_id,purpose_id);
`;
var libraryPlacementSchema = `
  CREATE TABLE IF NOT EXISTS catalog_projects (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, host_id TEXT NOT NULL, host_project_id TEXT NOT NULL,
    name TEXT NOT NULL, path TEXT, archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    PRIMARY KEY(actor_id,project_id), UNIQUE(actor_id,host_id,host_project_id),
    FOREIGN KEY(actor_id,project_id) REFERENCES catalog_folders(actor_id,folder_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS catalog_purposes (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, purpose_id TEXT NOT NULL, name TEXT NOT NULL,
    retired INTEGER NOT NULL DEFAULT 0 CHECK(retired IN (0,1)), version INTEGER NOT NULL DEFAULT 1,
    ${tagColorColumn},
    PRIMARY KEY(actor_id,project_id,purpose_id), UNIQUE(actor_id,project_id,name),
    FOREIGN KEY(actor_id,project_id) REFERENCES catalog_projects(actor_id,project_id)
  ) STRICT;
  ${workPurposesSchema}
  CREATE TABLE IF NOT EXISTS catalog_purpose_receipts (
    actor_id TEXT NOT NULL, command_id TEXT NOT NULL, signature TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY(actor_id,command_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS catalog_create_placements (
    actor_id TEXT NOT NULL, command_id TEXT NOT NULL, signature TEXT NOT NULL, placement TEXT NOT NULL,
    PRIMARY KEY(actor_id,command_id),
    FOREIGN KEY(actor_id,command_id) REFERENCES catalog_create_receipts(actor_id,command_id) ON DELETE CASCADE
  ) STRICT;
`;

// ../../packages/whiteboard-shared/src/stickers.ts
var yellow = "#f5c75e";
var orange = "#e99662";
var red = "#e87970";
var blue = "#8eb5dc";
var green = "#b3c894";
var pink = "#e9a9c7";
var purple = "#bab0da";
function path(d, fill = "none") {
  return { kind: "path", d, fill };
}
function circle(cx, cy, r, fill) {
  return { kind: "circle", cx, cy, r, fill };
}
function rect(x2, y, width, height, fill, rx = 1) {
  return { kind: "rect", x: x2, y, width, height, rx, fill };
}
function sticker(id, label, keywords, ...graphics) {
  return { id, label, keywords, graphics };
}
var definitions = [
  sticker(
    "smile",
    "\u7B11\u8138",
    "smile happy \u5F00\u5FC3 \u8868\u60C5",
    circle(12, 12, 9, yellow),
    path("M7 10q1-3 3 0m4 0q1-3 3 0M7 13h10q-1 6-5 6t-5-6Z", "#fff1be")
  ),
  sticker("plus", "\u52A0\u53F7", "plus add \u6DFB\u52A0 \u6B63\u5411", path("M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z", green)),
  sticker(
    "thumbs-up",
    "\u8D5E\u540C",
    "thumbs up agree good like \u8D5E \u70B9\u8D5E",
    path("M8 10c3-1 4-4 5-7 3 0 3 3 1 6h5q3 0 2 3l-2 8H8ZM3 10h5v10H3Z", yellow),
    path("M16 12h5m-6 4h5")
  ),
  sticker(
    "thumbs-down",
    "\u4E0D\u8D5E\u540C",
    "thumbs down disagree \u4E0D\u540C\u610F \u53CD\u5BF9",
    path("M8 14c3 1 4 4 5 7 3 0 3-3 1-6h5q3 0 2-3l-2-8H8ZM3 4h5v10H3Z", yellow),
    path("M16 12h5m-6-4h5")
  ),
  sticker(
    "heart",
    "\u7231\u5FC3",
    "heart love \u559C\u6B22 \u5173\u5FC3",
    path("M12 21C8 18 3 14 3 9 3 3 9 2 12 7c3-5 9-4 9 2 0 5-5 9-9 12Z", red)
  ),
  sticker(
    "wave",
    "\u6325\u624B",
    "wave hand hello \u4F60\u597D \u62DB\u547C",
    path(
      "m7 20-3-8q0-2 2-1l2 3-2-8q0-2 2-1l2 7V4q1-2 2 0v8l2-7q2-1 2 1l-1 7 2-4q2-1 2 1l-2 8q-3 5-10 2Z",
      yellow
    ),
    path("M3 5 5 3m14 1 2 2M2 8H1")
  ),
  sticker(
    "clap",
    "\u9F13\u638C",
    "clap applause hands \u652F\u6301 \u62CD\u624B",
    path("M4 20V9q1-2 2 0v5-8q1-2 2 0v7-9q1-2 2 0v9-7q1-2 2 0v9l2-3q2-1 2 1l-3 7Z", yellow),
    path("m14 20 4-7V7q2-2 2 0v13ZM5 2 4 1m10 2 1-2m6 3 1-1", "#f7d98b")
  ),
  sticker(
    "handshake",
    "\u63E1\u624B",
    "handshake agree partnership \u5408\u4F5C \u5171\u8BC6",
    path("m2 9 5-5 5 2 5-2 5 5-4 7-5 4-8-5Z", yellow),
    path("m8 9 4-3 4 3q0 3-3 2l-2-1-3 3m1 4 2-2m1 4 2-2m1 0 2-2")
  ),
  sticker(
    "heart-hand",
    "\u7528\u5FC3\u652F\u6301",
    "care heart support \u5173\u6000 \u611F\u8C22",
    path("M11 12C7 10 5 8 5 5q2-4 6 0 4-4 6 0 1 3-6 7Z", red),
    path("M3 15h4l4 2h6q2-1 1-3l3-1q2 4-3 7H6l-3 1Z", pink)
  ),
  sticker(
    "bulb",
    "\u60F3\u6CD5",
    "lightbulb idea insight \u7075\u611F \u70B9\u5B50",
    path("M8 16c0-3-4-4-3-8 1-7 13-7 14 0 1 4-3 5-3 8ZM8 17h8v4H8Z", "#f8dda0"),
    path("m10 15-1-6 3 2 3-2-1 6M9 19h6")
  ),
  sticker(
    "question",
    "\u95EE\u9898",
    "question help why \u7591\u95EE \u5E2E\u52A9",
    circle(12, 12, 9, purple),
    path("M9 8q0-4 4-3 5 2 0 6-2 1-1 4m0 3h.1")
  ),
  sticker(
    "alert",
    "\u63D0\u9192",
    "alert warning caution \u6CE8\u610F \u98CE\u9669 \u8B66\u544A",
    path("M12 3 22 21H2Z", yellow),
    path("M12 8v6"),
    circle(12, 17.5, 0.65, "#273443")
  ),
  sticker(
    "check",
    "\u5B8C\u6210",
    "check done yes success \u6210\u529F \u901A\u8FC7 \u5BF9\u52FE",
    rect(4, 4, 16, 16, green, 2),
    path("m7 11 4 4L22 5")
  ),
  sticker(
    "cross",
    "\u53D6\u6D88",
    "cross no cancel stop \u62D2\u7EDD \u9519\u8BEF \u5173\u95ED",
    circle(12, 12, 9, red),
    path("m8 8 8 8m0-8-8 8")
  ),
  sticker(
    "flag",
    "\u65D7\u5E1C",
    "flag milestone mark \u91CC\u7A0B\u7891 \u6807\u8BB0",
    path("M5 21V3m1 1h15l-4 6 4 5H6Z", red),
    circle(5, 3, 1.5, "#f7eee7")
  ),
  sticker(
    "bolt",
    "\u95EA\u7535",
    "bolt lightning zap fast \u5FEB\u901F \u80FD\u91CF",
    path("m14 2-11 12h7l-1 8L22 9h-8Z", yellow)
  ),
  sticker(
    "pin",
    "\u5730\u70B9",
    "pin location map \u5B9A\u4F4D \u4F4D\u7F6E",
    path("M12 22C8 16 4 13 4 9a8 8 0 0 1 16 0c0 4-4 7-8 13Z", red),
    circle(12, 9, 3, "#f4aa9f")
  ),
  sticker(
    "search",
    "\u53D1\u73B0",
    "search find discover \u641C\u7D22 \u67E5\u627E \u653E\u5927\u955C",
    circle(9, 9, 6.5, blue),
    path("m14 13 8 7-3 3-7-8Z", "#b9d5ec")
  ),
  sticker(
    "key",
    "\u94A5\u5319",
    "key access important \u5173\u952E \u6743\u9650",
    path("M14 11a6 6 0 1 0-5 4v6h4v-3h3v-3h-3Z", yellow),
    circle(8, 8, 2.5, "#f8e1aa")
  ),
  sticker(
    "party",
    "\u5E86\u795D",
    "party celebrate confetti \u5F69\u5E26 \u795D\u8D3A",
    path("M4 21 7 7l10 10Z", pink),
    path("m11 5 2-3m4 7 4-1m-7 5 5-6m1 9 3 2M7 3l1 1"),
    circle(18, 3, 1, yellow),
    circle(22, 12, 1, blue)
  ),
  sticker(
    "trophy",
    "\u5956\u676F",
    "trophy win award \u51A0\u519B \u5956\u52B1",
    path("M7 3h10v9q-1 5-5 5t-5-5Zm3 14h4v3h-4ZM7 21h10M7 5H3q0 8 5 7M17 5h4q0 8-5 7", yellow)
  ),
  sticker(
    "crown",
    "\u7687\u51A0",
    "crown royal best \u7B2C\u4E00 \u4F18\u79C0",
    path("M5 20 3 7l6 5 3-9 3 9 6-5-2 13Z", yellow),
    circle(3, 6, 1.4, "#f8e1aa"),
    circle(12, 3, 1.4, "#f8e1aa"),
    circle(21, 6, 1.4, "#f8e1aa")
  ),
  sticker(
    "gift",
    "\u793C\u7269",
    "gift present thanks \u8D60\u793C \u60CA\u559C",
    rect(4, 10, 16, 11, red),
    rect(3, 7, 18, 4, "#f2a79b"),
    path("M12 7v14M12 7C3 8 4 1 8 3l4 4Zm0 0c9 1 8-6 4-4Z", "#f1b1bd")
  ),
  sticker(
    "clock",
    "\u65F6\u949F",
    "clock time deadline \u65F6\u95F4 \u622A\u6B62",
    circle(12, 12, 9, blue),
    path("M12 6v7h5")
  ),
  sticker(
    "calendar",
    "\u65E5\u5386",
    "calendar date plan \u65E5\u671F \u8BA1\u5212",
    rect(3, 5, 18, 16, red, 2),
    path("M3 10h18M8 3v5m8-5v5M8 10v11m8-11v11M3 15h18")
  ),
  sticker(
    "hourglass",
    "\u6C99\u6F0F",
    "hourglass wait patience \u7B49\u5F85 \u5012\u8BA1\u65F6",
    path("M5 3h14c0 6-2 6-5 9 3 3 5 3 5 9H5c0-6 2-6 5-9-3-3-5-3-5-9Z", "#f9e8ba"),
    path("M6 6h12l-6 5Zm0 13 6-6 6 6Z", yellow),
    path("M4 2h16M4 22h16")
  ),
  sticker(
    "messages",
    "\u8BA8\u8BBA",
    "messages chat discuss \u5BF9\u8BDD \u6C9F\u901A",
    path("M14 17H7l-4 3v-7a7 7 0 1 1 11 4Z", blue),
    path("M14 10q8-2 8 5v7l-4-2q-7 1-8-5Z", "#aecbe5")
  ),
  sticker(
    "megaphone",
    "\u516C\u544A",
    "megaphone announce broadcast \u5BA3\u5E03 \u901A\u77E5",
    path("m3 10 13-6v16L3 14Zm3 5 2 6h4l-2-7Z", orange),
    path("M18 8q4 4 0 8m2-10q6 6 0 12")
  ),
  sticker(
    "pencil",
    "\u94C5\u7B14",
    "pencil edit write \u7F16\u8F91 \u4E66\u5199",
    path("m4 15 11-12q2-2 5 1t1 4L9 20l-7 2Z", yellow),
    path("m14 4 6 6M4 15l5 5m-6 1 2-5"),
    path("m3 22 5-1 4 1 3-2 4 1 3-2")
  ),
  sticker(
    "chart",
    "\u589E\u957F\u56FE\u8868",
    "chart growth graph mountain \u6570\u636E \u8FDB\u5C55",
    path("M3 21V4h3v14h15v3Z", purple),
    path("m7 15 4-5 4 2 6-8v14H7Z", green),
    path("m16 4 5-1 1 5")
  ),
  sticker(
    "trending-up",
    "\u5411\u4E0A\u8D8B\u52BF",
    "trending up progress improve \u63D0\u5347 \u8D8B\u52BF",
    path("M3 21V13h5v-4h5V5h6V2l4 5-4 5V9h-3v5h-5v4H7v3Z", purple)
  ),
  sticker(
    "send",
    "\u7EB8\u98DE\u673A",
    "send paper plane launch \u53D1\u9001 \u51FA\u53D1",
    path("M2 8 22 2l-6 20-5-8Z", blue),
    path("m3 8 8 6L22 2M11 14l-1 7 6-5")
  ),
  sticker(
    "sun",
    "\u592A\u9633",
    "sun bright day \u9633\u5149 \u660E\u4EAE",
    path("m12 1 2 5 4-3-1 5 5 1-4 4 4 3-5 1 1 5-5-3-3 4-1-5-5 1 3-5-4-3 5-1-1-5 5 3Z", "#f7dc8a"),
    circle(12, 12, 4.5, yellow)
  ),
  sticker(
    "sprout",
    "\u840C\u82BD",
    "sprout plant grow \u65B0\u82BD \u6210\u957F",
    path("M12 22V11M12 13C1 13 1 3 6 5c6 0 6 8 6 8Zm0-2C12 0 23 1 22 6c-1 6-10 5-10 5Z", green),
    path("M5 22h14")
  ),
  sticker(
    "flower",
    "\u82B1\u6735",
    "flower bloom beauty \u9C9C\u82B1 \u7EFD\u653E",
    path("M12 22V9m0 8q-9 0-9-6 7-1 9 6Zm0 3q9-1 9-7-7-1-9 7Z", green),
    path("M12 3q4-4 5 1 5-1 3 4 2 4-4 4-3 4-5-1-6 0-4-4-3-4 1-5Z", pink),
    circle(13, 6.5, 2, "#f6d58a")
  ),
  sticker(
    "coffee",
    "\u5496\u5561",
    "coffee break cup \u4F11\u606F \u5496\u5561\u676F",
    path("M4 8h13v9q-1 4-6 4t-7-4Zm13 1h3q4 5-3 7Z", "#c8a589"),
    path("M2 22h18M7 5q-2-2 0-4m5 4q-2-2 0-4")
  ),
  sticker(
    "piggy-bank",
    "\u50A8\u84C4\u7F50",
    "piggy bank save money \u5B58\u94B1 \u9884\u7B97",
    path("M6 7q-2-5 3-3l2 2q9-2 9 5l3 1v5l-4 1v4h-4v-3H9v3H5v-5Q0 15 3 10L1 8q3-2 5-1Z", pink),
    path("M10 8h5"),
    circle(18, 11, 0.6, "#273443")
  ),
  sticker(
    "arrow-right",
    "\u5411\u53F3",
    "arrow right next forward \u4E0B\u4E00\u6B65 \u524D\u8FDB",
    path("M3 9h11V3l8 9-8 9v-6H3Z", blue)
  ),
  sticker("arrow-up", "\u5411\u4E0A", "arrow up top \u4E0A\u5347 \u9876\u90E8", path("M9 22V11H3l9-9 9 9h-6v11Z", green)),
  sticker(
    "repeat",
    "\u5FAA\u73AF",
    "repeat loop cycle \u8FED\u4EE3 \u5FAA\u73AF",
    path("M5 9q1-7 10-5l2-2v6h-6l2-2q-5-1-6 4ZM19 15q-1 7-10 5l-2 2v-6h6l-2 2q5 1 6-4Z", green)
  ),
  sticker(
    "target",
    "\u76EE\u6807",
    "target aim focus \u4E13\u6CE8 \u9776\u5FC3",
    circle(12, 12, 9, red),
    circle(12, 12, 6, "#f9e8db"),
    circle(12, 12, 3, red),
    path("m12 12 9-9m-5 0h5v5")
  ),
  sticker(
    "rocket",
    "\u706B\u7BAD",
    "rocket launch release \u53D1\u5E03 \u542F\u52A8",
    path("M9 16 5 19l-1-7 4-3m7 6 0 5-6 1 3-4", orange),
    path("M7 15Q7 3 21 2q1 13-11 15Z", blue),
    circle(15, 8, 2.5, "#dcebf5"),
    path("m7 17-4 4 5-1", yellow)
  )
];
var byId = new Map(definitions.map((definition) => [definition.id, definition]));
var stickerCatalog = definitions.map(
  ({ id, label, keywords }) => ({
    id,
    label,
    keywords
  })
);

// src/modules/catalog/domain/thumbnail.ts
var previewBytes = 128 * 1024;

// src/infrastructure/adapters/library-placement/tags.ts
var tagCount = `SELECT COUNT(*) FROM catalog_work_purposes AS x
  WHERE x.actor_id=p.actor_id AND x.project_id=p.project_id AND x.purpose_id=p.purpose_id`;
var purposeColumns = `p.*, (${tagCount}) AS affected_works`;

// src/infrastructure/adapters/library-placement/restorable-folder.ts
function contentSource(kind, from, id) {
  const individualTrash = `NOT EXISTS (SELECT 1 FROM catalog_folder_batch_works bw
    WHERE bw.actor_id=p.owner_actor_id AND bw.kind='${kind}' AND bw.work_id=${id} AND bw.inherited=1)`;
  const placement = `SELECT p.folder_id ${from} WHERE p.owner_actor_id=? AND ${id}=?`;
  return {
    from,
    id,
    individualTrash,
    placement,
    activePlacement: `${placement} AND p.trashed_at_millis IS NULL`,
    visiblePlacement: `${placement} AND (p.trashed_at_millis IS NULL OR ${individualTrash})`
  };
}
var contentSources = {
  htmlPage: contentSource("htmlPage", "FROM html_pages AS p", "p.page_id"),
  workbook: contentSource("workbook", "FROM workbooks AS p", "p.workbook_id"),
  document: contentSource("document", "FROM documents AS p", "p.document_id")
};

// src/infrastructure/adapters/workbooks/storage.ts
function isScalar(value) {
  return value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);
}
function isStoredCell(cell) {
  return isScalar(cell) || typeof cell === "object" && cell !== null && "formula" in cell && typeof cell.formula === "string" && "value" in cell && isScalar(cell.value) && Object.keys(cell).length === 2;
}
var scalar = custom(isScalar);
var canonicalRow = custom(
  (values) => Array.isArray(values) && values.every(isStoredCell)
);
var normalizedRow = array(union([scalar, object({ formula: string2(), value: scalar })]));
var chart = object({
  id: string2(),
  title: string2(),
  type: _enum(["column", "bar", "line", "pie"]),
  source: object({
    startRow: number2(),
    endRow: number2(),
    startColumn: number2(),
    endColumn: number2()
  }),
  position: object({
    row: number2(),
    column: number2(),
    offsetX: number2().optional(),
    offsetY: number2().optional()
  })
});
var storedSheets = array(
  object({
    sheetId: string2(),
    name: string2(),
    nativeJson: string2().optional(),
    charts: array(chart).optional(),
    columns: array(object({ columnId: string2(), name: string2() })),
    rows: array(
      object({
        rowId: string2(),
        values: union([canonicalRow, normalizedRow])
      })
    )
  })
);
var versionText = string2().regex(/^[0-9]+$/u).transform((value) => BigInt(value));
var storedEntry = object({
  workbookId: string2(),
  title: string2(),
  pinned: boolean2(),
  entryVersion: versionText,
  updatedAtMillis: versionText,
  revision: versionText,
  folderId: string2().optional(),
  projectId: string2().optional(),
  tagIds: array(string2()),
  trashedAtMillis: versionText.optional()
});

// src/infrastructure/adapters/workbooks/card-preview.ts
var columnLimit = 4;
var rowLimit = 3;
var textLimit = 32;
function legacyScalar(path2) {
  return `CASE json_type(legacy, '${path2}')
    WHEN 'true' THEN 'true' WHEN 'false' THEN 'false'
    ELSE json_extract(legacy, '${path2}') END`;
}
function extractText(path2) {
  return `substr(CASE json_type(legacy, '${path2}')
    WHEN 'object' THEN ${legacyScalar(path2 + ".value")}
    ELSE ${legacyScalar(path2)} END, 1, ${textLimit + 1})`;
}
var legacyColumns = Array.from(
  { length: columnLimit },
  (_, i2) => extractText(`$[0].columns[${i2}].name`)
);
var legacyRows = Array.from({ length: rowLimit }, (_, r) => {
  const values = Array.from(
    { length: columnLimit },
    (_2, c) => extractText(`$[0].rows[${r}].values[${c}]`)
  );
  return "json_array(" + values.join(",") + ")";
});
var previewSql = `WITH selected AS MATERIALIZED (
  SELECT head.workbook_id, saved.preview, CASE WHEN json_valid(rev.content) THEN jsonb(rev.content) END AS legacy
  FROM json_each(?) AS targets
  JOIN workbooks AS head ON head.workbook_id=targets.key
    AND CAST(head.head_revision AS TEXT)=targets.value
  LEFT JOIN workbook_card_previews AS saved ON saved.workbook_id=head.workbook_id
    AND saved.revision=head.head_revision
  LEFT JOIN workbook_revisions AS rev ON rev.workbook_id=head.workbook_id
    AND rev.revision=head.head_revision AND saved.preview IS NULL
  WHERE head.owner_actor_id=? AND head.trashed_at_millis IS NULL
)
SELECT workbook_id, preview, CASE WHEN legacy IS NOT NULL THEN json_object(
  'sheetName', ${extractText("$[0].name")},
  'columns', json_array(${legacyColumns.join(",")}),
  'rowCount', json_array_length(legacy, '$[0].rows'),
  'rows', json_array(${legacyRows.join(",")})
) END AS fallback FROM selected`;

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/convertFileContentToUint8ArrayUniversal.js
function convertFileContentToUint8Array(fileContent) {
  if (fileContent instanceof Blob) {
    return fileContent.arrayBuffer().then(arrayBufferToUint8Array);
  }
  if (fileContent instanceof ArrayBuffer) {
    return Promise.resolve(arrayBufferToUint8Array(fileContent));
  }
  throw new Error("Unsupported file content type. Expected: `ArrayBuffer` or `Blob`");
}
function arrayBufferToUint8Array(arrayBuffer) {
  return new Uint8Array(arrayBuffer);
}

// ../../../../node_modules/.pnpm/fflate@0.8.3/node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a3;
var Worker;
var isMarkedAsUntransferable;
var workerAdd = ";var __w=require('worker_threads');__w.parentPort.on('message',function(m){onmessage({data:m})}),postMessage=function(m,t){__w.parentPort.postMessage(m,t)},close=process.exit;self=global";
try {
  _a3 = require2("worker_threads"), Worker = _a3.Worker, isMarkedAsUntransferable = _a3.isMarkedAsUntransferable;
} catch (e) {
}
var wk = Worker ? function(c, _, msg, transfer, cb) {
  var done = false;
  var w = new Worker(c + workerAdd, { eval: true }).on("error", function(e) {
    return cb(e, null);
  }).on("message", function(m) {
    return cb(null, m);
  }).on("exit", function(c2) {
    if (c2 && !done)
      cb(new Error("exited with code " + c2), null);
  });
  if (isMarkedAsUntransferable)
    transfer = transfer.filter(function(t) {
      return !isMarkedAsUntransferable(t);
    });
  w.postMessage(msg, transfer);
  w.terminate = function() {
    done = true;
    return Worker.prototype.terminate.call(w);
  };
  return w;
} : function(_, __, ___, ____, cb) {
  setImmediate(function() {
    return cb(new Error("async operations unsupported - update to Node 12+ (or Node 10-11 with the --experimental-worker CLI flag)"), null);
  });
  var NOP = function() {
  };
  return {
    terminate: NOP,
    postMessage: NOP
  };
};
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
};
var _a3 = freb(fleb, 2);
var fl = _a3.b;
var revfl = _a3.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flm = /* @__PURE__ */ hMap(flt, 9, 0);
var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var wbits = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
};
var wbits16 = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
  d[o + 2] |= v >> 16;
};
var hTree = function(d, mb) {
  var t = [];
  for (var i2 = 0; i2 < d.length; ++i2) {
    if (d[i2])
      t.push({ s: i2, f: d[i2] });
  }
  var s = t.length;
  var t2 = t.slice();
  if (!s)
    return { t: et, l: 0 };
  if (s == 1) {
    var v = new u8(t[0].s + 1);
    v[t[0].s] = 1;
    return { t: v, l: 1 };
  }
  t.sort(function(a, b) {
    return a.f - b.f;
  });
  t.push({ s: -1, f: 25001 });
  var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
  t[0] = { s: -1, f: l.f + r.f, l, r };
  while (i1 != s - 1) {
    l = t[t[i0].f < t[i22].f ? i0++ : i22++];
    r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
    t[i1++] = { s: -1, f: l.f + r.f, l, r };
  }
  var maxSym = t2[0].s;
  for (var i2 = 1; i2 < s; ++i2) {
    if (t2[i2].s > maxSym)
      maxSym = t2[i2].s;
  }
  var tr = new u16(maxSym + 1);
  var mbt = ln(t[i1 - 1], tr, 0);
  if (mbt > mb) {
    var i2 = 0, dt = 0;
    var lft = mbt - mb, cst = 1 << lft;
    t2.sort(function(a, b) {
      return tr[b.s] - tr[a.s] || a.f - b.f;
    });
    for (; i2 < s; ++i2) {
      var i2_1 = t2[i2].s;
      if (tr[i2_1] > mb) {
        dt += cst - (1 << mbt - tr[i2_1]);
        tr[i2_1] = mb;
      } else
        break;
    }
    dt >>= lft;
    while (dt > 0) {
      var i2_2 = t2[i2].s;
      if (tr[i2_2] < mb)
        dt -= 1 << mb - tr[i2_2]++ - 1;
      else
        ++i2;
    }
    for (; i2 >= 0 && dt; --i2) {
      var i2_3 = t2[i2].s;
      if (tr[i2_3] == mb) {
        --tr[i2_3];
        ++dt;
      }
    }
    mbt = mb;
  }
  return { t: new u8(tr), l: mbt };
};
var ln = function(n, l, d) {
  return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
};
var lc = function(c) {
  var s = c.length;
  while (s && !c[--s])
    ;
  var cl = new u16(++s);
  var cli = 0, cln = c[0], cls = 1;
  var w = function(v) {
    cl[cli++] = v;
  };
  for (var i2 = 1; i2 <= s; ++i2) {
    if (c[i2] == cln && i2 != s)
      ++cls;
    else {
      if (!cln && cls > 2) {
        for (; cls > 138; cls -= 138)
          w(32754);
        if (cls > 2) {
          w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
          cls = 0;
        }
      } else if (cls > 3) {
        w(cln), --cls;
        for (; cls > 6; cls -= 6)
          w(8304);
        if (cls > 2)
          w(cls - 3 << 5 | 8208), cls = 0;
      }
      while (cls--)
        w(cln);
      cls = 1;
      cln = c[i2];
    }
  }
  return { c: cl.subarray(0, cli), n: s };
};
var clen = function(cf, cl) {
  var l = 0;
  for (var i2 = 0; i2 < cl.length; ++i2)
    l += cf[i2] * cl[i2];
  return l;
};
var wfblk = function(out, pos, dat) {
  var s = dat.length;
  var o = shft(pos + 2);
  out[o] = s & 255;
  out[o + 1] = s >> 8;
  out[o + 2] = out[o] ^ 255;
  out[o + 3] = out[o + 1] ^ 255;
  for (var i2 = 0; i2 < s; ++i2)
    out[o + i2 + 4] = dat[i2];
  return (o + 4 + s) * 8;
};
var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
  wbits(out, p++, final);
  ++lf[256];
  var _a4 = hTree(lf, 15), dlt = _a4.t, mlb = _a4.l;
  var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
  var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
  var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
  var lcfreq = new u16(19);
  for (var i2 = 0; i2 < lclt.length; ++i2)
    ++lcfreq[lclt[i2] & 31];
  for (var i2 = 0; i2 < lcdt.length; ++i2)
    ++lcfreq[lcdt[i2] & 31];
  var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
  var nlcc = 19;
  for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
    ;
  var flen = bl + 5 << 3;
  var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
  var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
  if (bs >= 0 && flen <= ftlen && flen <= dtlen)
    return wfblk(out, p, dat.subarray(bs, bs + bl));
  var lm, ll, dm, dl;
  wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
  if (dtlen < ftlen) {
    lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
    var llm = hMap(lct, mlcb, 0);
    wbits(out, p, nlc - 257);
    wbits(out, p + 5, ndc - 1);
    wbits(out, p + 10, nlcc - 4);
    p += 14;
    for (var i2 = 0; i2 < nlcc; ++i2)
      wbits(out, p + 3 * i2, lct[clim[i2]]);
    p += 3 * nlcc;
    var lcts = [lclt, lcdt];
    for (var it = 0; it < 2; ++it) {
      var clct = lcts[it];
      for (var i2 = 0; i2 < clct.length; ++i2) {
        var len = clct[i2] & 31;
        wbits(out, p, llm[len]), p += lct[len];
        if (len > 15)
          wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
      }
    }
  } else {
    lm = flm, ll = flt, dm = fdm, dl = fdt;
  }
  for (var i2 = 0; i2 < li; ++i2) {
    var sym = syms[i2];
    if (sym > 255) {
      var len = sym >> 18 & 31;
      wbits16(out, p, lm[len + 257]), p += ll[len + 257];
      if (len > 7)
        wbits(out, p, sym >> 23 & 31), p += fleb[len];
      var dst = sym & 31;
      wbits16(out, p, dm[dst]), p += dl[dst];
      if (dst > 3)
        wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
    } else {
      wbits16(out, p, lm[sym]), p += ll[sym];
    }
  }
  wbits16(out, p, lm[256]);
  return p + ll[256];
};
var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
var et = /* @__PURE__ */ new u8(0);
var dflt = function(dat, lvl, plvl, pre, post, st) {
  var s = st.z || dat.length;
  var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
  var w = o.subarray(pre, o.length - post);
  var lst = st.l;
  var pos = (st.r || 0) & 7;
  if (lvl) {
    if (pos)
      w[0] = st.r >> 3;
    var opt = deo[lvl - 1];
    var n = opt >> 13, c = opt & 8191;
    var msk_1 = (1 << plvl) - 1;
    var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
    var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
    var hsh = function(i3) {
      return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
    };
    var syms = new i32(25e3);
    var lf = new u16(288), df = new u16(32);
    var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
    for (; i2 + 2 < s; ++i2) {
      var hv = hsh(i2);
      var imod = i2 & 32767, pimod = head[hv];
      prev[imod] = pimod;
      head[hv] = imod;
      if (wi <= i2) {
        var rem = s - i2;
        if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
          pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
          li = lc_1 = eb = 0, bs = i2;
          for (var j = 0; j < 286; ++j)
            lf[j] = 0;
          for (var j = 0; j < 30; ++j)
            df[j] = 0;
        }
        var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
        if (rem > 2 && hv == hsh(i2 - dif)) {
          var maxn = Math.min(n, rem) - 1;
          var maxd = Math.min(32767, i2);
          var ml = Math.min(258, rem);
          while (dif <= maxd && --ch_1 && imod != pimod) {
            if (dat[i2 + l] == dat[i2 + l - dif]) {
              var nl = 0;
              for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                ;
              if (nl > l) {
                l = nl, d = dif;
                if (nl > maxn)
                  break;
                var mmd = Math.min(dif, nl - 2);
                var md = 0;
                for (var j = 0; j < mmd; ++j) {
                  var ti = i2 - dif + j & 32767;
                  var pti = prev[ti];
                  var cd = ti - pti & 32767;
                  if (cd > md)
                    md = cd, pimod = ti;
                }
              }
            }
            imod = pimod, pimod = prev[imod];
            dif += imod - pimod & 32767;
          }
        }
        if (d) {
          syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
          var lin = revfl[l] & 31, din = revfd[d] & 31;
          eb += fleb[lin] + fdeb[din];
          ++lf[257 + lin];
          ++df[din];
          wi = i2 + l;
          ++lc_1;
        } else {
          syms[li++] = dat[i2];
          ++lf[dat[i2]];
        }
      }
    }
    for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
      syms[li++] = dat[i2];
      ++lf[dat[i2]];
    }
    pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
    if (!lst) {
      st.r = pos & 7 | w[pos / 8 | 0] << 3;
      pos -= 7;
      st.h = head, st.p = prev, st.i = i2, st.w = wi;
    }
  } else {
    for (var i2 = st.w || 0; i2 < s + lst; i2 += 65535) {
      var e = i2 + 65535;
      if (e >= s) {
        w[pos / 8 | 0] = lst;
        e = s;
      }
      pos = wfblk(w, pos + 1, dat.subarray(i2, e));
    }
    st.i = s;
  }
  return slc(o, 0, pre + shft(pos) + post);
};
var crct = /* @__PURE__ */ (function() {
  var t = new Int32Array(256);
  for (var i2 = 0; i2 < 256; ++i2) {
    var c = i2, k = 9;
    while (--k)
      c = (c & 1 && -306674912) ^ c >>> 1;
    t[i2] = c;
  }
  return t;
})();
var crc = function() {
  var c = -1;
  return {
    p: function(d) {
      var cr = c;
      for (var i2 = 0; i2 < d.length; ++i2)
        cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
      c = cr;
    },
    d: function() {
      return ~c;
    }
  };
};
var dopt = function(dat, opt, pre, post, st) {
  if (!st) {
    st = { l: 1 };
    if (opt.dictionary) {
      var dict = opt.dictionary.subarray(-32768);
      var newDat = new u8(dict.length + dat.length);
      newDat.set(dict);
      newDat.set(dat, dict.length);
      dat = newDat;
      st.w = dict.length;
    }
  }
  return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
};
var mrg = function(a, b) {
  var o = {};
  for (var k in a)
    o[k] = a[k];
  for (var k in b)
    o[k] = b[k];
  return o;
};
var wcln = function(fn, fnStr, td2) {
  var dt = fn();
  var st = fn.toString();
  var ks = st.slice(st.indexOf("[") + 1, st.lastIndexOf("]")).replace(/\s+/g, "").split(",");
  for (var i2 = 0; i2 < dt.length; ++i2) {
    var v = dt[i2], k = ks[i2];
    if (typeof v == "function") {
      fnStr += ";" + k + "=";
      var st_1 = v.toString();
      if (v.prototype) {
        if (st_1.indexOf("[native code]") != -1) {
          var spInd = st_1.indexOf(" ", 8) + 1;
          fnStr += st_1.slice(spInd, st_1.indexOf("(", spInd));
        } else {
          fnStr += st_1;
          for (var t in v.prototype)
            fnStr += ";" + k + ".prototype." + t + "=" + v.prototype[t].toString();
        }
      } else
        fnStr += st_1;
    } else
      td2[k] = v;
  }
  return fnStr;
};
var ch = [];
var cbfs = function(v) {
  var tl = [];
  for (var k in v) {
    if (v[k].buffer) {
      tl.push((v[k] = new v[k].constructor(v[k])).buffer);
    }
  }
  return tl;
};
var wrkr = function(fns, init, id, cb) {
  if (!ch[id]) {
    var fnStr = "", td_1 = {}, m = fns.length - 1;
    for (var i2 = 0; i2 < m; ++i2)
      fnStr = wcln(fns[i2], fnStr, td_1);
    ch[id] = { c: wcln(fns[m], fnStr, td_1), e: td_1 };
  }
  var td2 = mrg({}, ch[id].e);
  return wk(ch[id].c + ";onmessage=function(e){for(var k in e.data)self[k]=e.data[k];onmessage=" + init.toString() + "}", id, td2, cbfs(td2), cb);
};
var bDflt = function() {
  return [u8, u16, i32, fleb, fdeb, clim, revfl, revfd, flm, flt, fdm, fdt, rev, deo, et, hMap, wbits, wbits16, hTree, ln, lc, clen, wfblk, wblk, shft, slc, dflt, dopt, deflateSync, pbf];
};
var pbf = function(msg) {
  return postMessage(msg, [msg.buffer]);
};
var cbify = function(dat, opts, fns, init, id, cb) {
  var w = wrkr(fns, init, id, function(err2, dat2) {
    w.terminate();
    cb(err2, dat2);
  });
  w.postMessage([dat, opts], opts.consume ? [dat.buffer] : []);
  return function() {
    w.terminate();
  };
};
var wbytes = function(d, b, v) {
  for (; v; ++b)
    d[b] = v, v >>>= 8;
};
function deflate(data, opts, cb) {
  if (!cb)
    cb = opts, opts = {};
  if (typeof cb != "function")
    err(7);
  return cbify(data, opts, [
    bDflt
  ], function(ev) {
    return pbf(deflateSync(ev.data[0], ev.data[1]));
  }, 0, cb);
}
function deflateSync(data, opts) {
  return dopt(data, opts || {}, 0, 0);
}
var fltn = function(d, p, t, o) {
  for (var k in d) {
    var val = d[k], n = p + k, op = o;
    if (Array.isArray(val))
      op = mrg(o, val[1]), val = val[0];
    if (ArrayBuffer.isView(val))
      t[n] = [val, op];
    else {
      t[n += "/"] = [new u8(0), op];
      fltn(val, n, t, o);
    }
  }
};
var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
function strToU8(str, latin1) {
  if (latin1) {
    var ar_1 = new u8(str.length);
    for (var i2 = 0; i2 < str.length; ++i2)
      ar_1[i2] = str.charCodeAt(i2);
    return ar_1;
  }
  if (te)
    return te.encode(str);
  var l = str.length;
  var ar = new u8(str.length + (str.length >> 1));
  var ai = 0;
  var w = function(v) {
    ar[ai++] = v;
  };
  for (var i2 = 0; i2 < l; ++i2) {
    if (ai + 5 > ar.length) {
      var n = new u8(ai + 8 + (l - i2 << 1));
      n.set(ar);
      ar = n;
    }
    var c = str.charCodeAt(i2);
    if (c < 128 || latin1)
      w(c);
    else if (c < 2048)
      w(192 | c >> 6), w(128 | c & 63);
    else if (c > 55295 && c < 57344)
      c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i2) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
    else
      w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
  }
  return slc(ar, 0, ai);
}
var exfl = function(ex) {
  var le = 0;
  if (ex) {
    for (var k in ex) {
      var l = ex[k].length;
      if (l > 65535)
        err(9);
      le += l + 4;
    }
  }
  return le;
};
var wzh = function(d, b, f, fn, u, c, ce, co) {
  var fl2 = fn.length, ex = f.extra, col = co && co.length;
  var exl = exfl(ex);
  wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
  if (ce != null)
    d[b++] = 20, d[b++] = f.os;
  d[b] = 20, b += 2;
  d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
  d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
  var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
  if (y < 0 || y > 119)
    err(10);
  wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
  if (c != -1) {
    wbytes(d, b, f.crc);
    wbytes(d, b + 4, c < 0 ? -c - 2 : c);
    wbytes(d, b + 8, f.size);
  }
  wbytes(d, b + 12, fl2);
  wbytes(d, b + 14, exl), b += 16;
  if (ce != null) {
    wbytes(d, b, col);
    wbytes(d, b + 6, f.attrs);
    wbytes(d, b + 10, ce), b += 14;
  }
  d.set(fn, b);
  b += fl2;
  if (exl) {
    for (var k in ex) {
      var exf = ex[k], l = exf.length;
      wbytes(d, b, +k);
      wbytes(d, b + 2, l);
      d.set(exf, b + 4), b += 4 + l;
    }
  }
  if (col)
    d.set(co, b), b += col;
  return b;
};
var wzf = function(o, b, c, d, e) {
  wbytes(o, b, 101010256);
  wbytes(o, b + 8, c);
  wbytes(o, b + 10, c);
  wbytes(o, b + 12, d);
  wbytes(o, b + 16, e);
};
function zip(data, opts, cb) {
  if (!cb)
    cb = opts, opts = {};
  if (typeof cb != "function")
    err(7);
  var r = {};
  fltn(data, "", r, opts);
  var k = Object.keys(r);
  var lft = k.length, o = 0, tot = 0;
  var slft = lft, files2 = new Array(lft);
  var term = [];
  var tAll = function() {
    for (var i3 = 0; i3 < term.length; ++i3)
      term[i3]();
  };
  var cbd = function(a, b) {
    mt(function() {
      cb(a, b);
    });
  };
  mt(function() {
    cbd = cb;
  });
  var cbf = function() {
    var out = new u8(tot + 22), oe = o, cdl = tot - o;
    tot = 0;
    for (var i3 = 0; i3 < slft; ++i3) {
      var f = files2[i3];
      try {
        var l = f.c.length;
        wzh(out, tot, f, f.f, f.u, l);
        var badd = 30 + f.f.length + exfl(f.extra);
        var loc = tot + badd;
        out.set(f.c, loc);
        wzh(out, o, f, f.f, f.u, l, tot, f.m), o += 16 + badd + (f.m ? f.m.length : 0), tot = loc + l;
      } catch (e) {
        return cbd(e, null);
      }
    }
    wzf(out, o, files2.length, cdl, oe);
    cbd(null, out);
  };
  if (!lft)
    cbf();
  var _loop_1 = function(i3) {
    var fn = k[i3];
    var _a4 = r[fn], file = _a4[0], p = _a4[1];
    var c = crc(), size = file.length;
    c.p(file);
    var f = strToU8(fn), s = f.length;
    var com = p.comment, m = com && strToU8(com), ms = m && m.length;
    var exl = exfl(p.extra);
    var compression = p.level == 0 ? 0 : 8;
    var cbl = function(e, d) {
      if (e) {
        tAll();
        cbd(e, null);
      } else {
        var l = d.length;
        files2[i3] = mrg(p, {
          size,
          crc: c.d(),
          c: d,
          f,
          m,
          u: s != fn.length || m && com.length != ms,
          compression
        });
        o += 30 + s + exl + l;
        tot += 76 + 2 * (s + exl) + (ms || 0) + l;
        if (!--lft)
          cbf();
      }
    };
    if (s > 65535)
      cbl(err(11, 0, 1), null);
    if (!compression)
      cbl(null, file);
    else if (size < 16e4) {
      try {
        cbl(null, deflateSync(file, p));
      } catch (e) {
        cbl(e, null);
      }
    } else
      term.push(deflate(file, p, cbl));
  };
  for (var i2 = 0; i2 < slft; ++i2) {
    _loop_1(i2);
  }
  return tAll;
}
function zipSync(data, opts) {
  if (!opts)
    opts = {};
  var r = {};
  var files2 = [];
  fltn(data, "", r, opts);
  var o = 0;
  var tot = 0;
  for (var fn in r) {
    var _a4 = r[fn], file = _a4[0], p = _a4[1];
    var compression = p.level == 0 ? 0 : 8;
    var f = strToU8(fn), s = f.length;
    var com = p.comment, m = com && strToU8(com), ms = m && m.length;
    var exl = exfl(p.extra);
    if (s > 65535)
      err(11);
    var d = compression ? deflateSync(file, p) : file, l = d.length;
    var c = crc();
    c.p(file);
    files2.push(mrg(p, {
      size: file.length,
      crc: c.d(),
      c: d,
      f,
      m,
      u: s != fn.length || m && com.length != ms,
      o,
      compression
    }));
    o += 30 + s + exl + l;
    tot += 76 + 2 * (s + exl) + (ms || 0) + l;
  }
  var out = new u8(tot + 22), oe = o, cdl = tot - o;
  for (var i2 = 0; i2 < files2.length; ++i2) {
    var f = files2[i2];
    wzh(out, f.o, f, f.f, f.u, f.c.length);
    var badd = 30 + f.f.length + exfl(f.extra);
    out.set(f.c, f.o + badd);
    wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
  }
  wzf(out, o, files2.length, cdl, oe);
  return out;
}
var mt = typeof queueMicrotask == "function" ? queueMicrotask : typeof setTimeout == "function" ? setTimeout : function(fn) {
  fn();
};

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/zip/zipToArrayBuffer.js
function zipToArrayBuffer(files2) {
  return zipAsync(files2).then(function(uint8Array) {
    return uint8Array.buffer;
  });
}
function zipAsync(files2) {
  return new Promise(function(resolve, reject) {
    zip(files2, function(error2, uint8Array) {
      if (error2) {
        reject(error2);
      } else {
        resolve(uint8Array);
      }
    });
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/zip/zipToArrayBufferSync.js
function zipToArrayBufferSync(files2) {
  var uint8Array = zipSync(files2);
  return uint8Array.buffer;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/convertFilesContentToUint8Arrays.js
function convertFilesContentToUint8Arrays(files2, convertFileContentToUint8Array2) {
  var convertedFiles = {};
  return Promise.all(Object.keys(files2).map(function(key) {
    if (files2[key] instanceof Uint8Array) {
      convertedFiles[key] = files2[key];
    } else if (typeof files2[key] === "string") {
      convertedFiles[key] = convertStringToUint8Array(files2[key]);
    } else {
      return convertFileContentToUint8Array2(files2[key]).then(function(uint8Array) {
        convertedFiles[key] = uint8Array;
      });
    }
  })).then(function() {
    return convertedFiles;
  });
}
function convertStringToUint8Array(string3) {
  return strToU8(string3);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/convertArrayBufferToXlsxBlob.js
function convertArrayBufferToXlsxBlob(arrayBuffer) {
  return new Blob([arrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/features/getAdditionalContent.js
function _createForOfIteratorHelperLoose(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray(r, a) : void 0;
  }
}
function _arrayLikeToArray(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function getAdditionalContent(fileName, features, sheetOptions, properties) {
  var content = "";
  for (var _iterator2 = _createForOfIteratorHelperLoose(features), _step2; !(_step2 = _iterator2()).done; ) {
    var feature = _step2.value;
    var transform5 = feature.files && feature.files.transform && feature.files.transform[fileName];
    if (transform5 && transform5.insert) {
      var insertedContent = transform5.insert(sheetOptions, properties);
      if (insertedContent) {
        content += insertedContent;
      }
    }
  }
  return content;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/features/transformContent.js
function _createForOfIteratorHelperLoose2(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray2(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray2(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray2(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray2(r, a) : void 0;
  }
}
function _arrayLikeToArray2(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function transformContent(content, fileName, features, sheetOptions, properties) {
  for (var _iterator2 = _createForOfIteratorHelperLoose2(features), _step2; !(_step2 = _iterator2()).done; ) {
    var feature = _step2.value;
    var transform5 = feature.files && feature.files.transform && feature.files.transform[fileName];
    if (transform5 && transform5.transform) {
      content = transform5.transform(content, sheetOptions, properties);
    }
  }
  return content;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/escapeXmlSpecialCharacters.js
function escapeXmlSpecialCharacters(string3, _ref) {
  var isAttributeValue = _ref.isAttributeValue;
  string3 = replaceAll(string3, "&", "&amp;");
  string3 = replaceAll(string3, ">", "&gt;");
  string3 = replaceAll(string3, "<", "&lt;");
  if (isAttributeValue) {
    string3 = replaceAll(string3, "'", "&apos;");
    string3 = replaceAll(string3, '"', "&quot;");
  }
  return string3;
}
function replaceAll(string3, replacedSubstring, replacementSubstring) {
  if (string3.replaceAll) {
    return string3.replaceAll(replacedSubstring, replacementSubstring);
  }
  return string3.replace(new RegExp(replacedSubstring, "g"), replacementSubstring);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/removeInvalidXmlCharacters.js
var INVALID_CHARACTERS = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\0-\x08\x0B\f\x0E-\x1F\uD800-\uDFFF\uFFFD\uFFFE\uFFFF]/g;
var DISCOURAGED_CHARACTERS = new RegExp("([\\x7F-\\x84]|[\\x86-\\x9F]|[\\uFDD0-\\uFDEF]|(?:\\uD83F[\\uDFFE\\uDFFF])|(?:\\uD87F[\\uDFFE\\uDFFF])|(?:\\uD8BF[\\uDFFE\\uDFFF])|(?:\\uD8FF[\\uDFFE\\uDFFF])|(?:\\uD93F[\\uDFFE\\uDFFF])|(?:\\uD97F[\\uDFFE\\uDFFF])|(?:\\uD9BF[\\uDFFE\\uDFFF])|(?:\\uD9FF[\\uDFFE\\uDFFF])|(?:\\uDA3F[\\uDFFE\\uDFFF])|(?:\\uDA7F[\\uDFFE\\uDFFF])|(?:\\uDABF[\\uDFFE\\uDFFF])|(?:\\uDAFF[\\uDFFE\\uDFFF])|(?:\\uDB3F[\\uDFFE\\uDFFF])|(?:\\uDB7F[\\uDFFE\\uDFFF])|(?:\\uDBBF[\\uDFFE\\uDFFF])|(?:\\uDBFF[\\uDFFE\\uDFFF]))", "g");
function removeInvalidXmlCharacters(string3) {
  string3 = string3.replace(INVALID_CHARACTERS, function(match) {
    return match.length === 2 ? match : "";
  });
  string3 = string3.replace(DISCOURAGED_CHARACTERS, "");
  return string3;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/sanitizeAttributeValue.js
function sanitizeAttributeValue(attributeValue) {
  if (typeof attributeValue !== "string") {
    throw new TypeError("Argument must be a string");
  }
  attributeValue = removeInvalidXmlCharacters(attributeValue);
  return escapeXmlSpecialCharacters(attributeValue, {
    isAttributeValue: true
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/sanitizeAttributeName.js
function sanitizeAttributeName(attributeName) {
  if (typeof attributeName !== "string") {
    throw new TypeError("Argument must be a string");
  }
  attributeName = removeInvalidXmlCharacters(attributeName);
  return attributeName.replace(/[^a-zA-Z_0-9-.:]/g, "").replace(/^[^a-zA-Z_]+/, "");
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getAttributesString.js
function getAttributesString(attributes) {
  return Object.keys(attributes).map(function(name) {
    return "".concat(sanitizeAttributeName(name), '="').concat(sanitizeAttributeValue(String(attributes[name])), '"');
  }).reduce(function(combined, part) {
    return combined + " " + part;
  }, "");
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getOpeningTagMarkup.js
function getOpeningTagMarkup(tagName, attributes) {
  return "<" + tagName + (attributes ? getAttributesString(attributes) : "") + ">";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getClosingTagMarkup.js
function getClosingTagMarkup(tagName) {
  return "</" + tagName + ">";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getSelfClosingTagMarkup.js
function getSelfClosingTagMarkup(tagName, attributes) {
  return getOpeningTagMarkup(tagName, attributes).slice(0, -1) + "/>";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/features/getElementXml.js
function _createForOfIteratorHelperLoose3(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray3(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray3(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray3(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray3(r, a) : void 0;
  }
}
function _arrayLikeToArray3(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function getElementXml(fileName, tagName, attributes, innerXml, index, properties, sheetOptionsOrSheetsOptions, features) {
  for (var _iterator2 = _createForOfIteratorHelperLoose3(features), _step2; !(_step2 = _iterator2()).done; ) {
    var feature = _step2.value;
    var transform5 = feature.files && feature.files.transform && feature.files.transform[fileName];
    if (transform5) {
      if (transform5.transformElementAttributes) {
        attributes = transform5.transformElementAttributes(tagName, attributes || NO_ATTRIBUTES, index, sheetOptionsOrSheetsOptions, properties);
        if (attributes === void 0) {
          throw new Error("`transformElementAttributes()` can't return `undefined`");
        }
      }
      if (transform5.transformElementContent) {
        innerXml = transform5.transformElementContent(tagName, innerXml || null, index, sheetOptionsOrSheetsOptions, properties);
        if (innerXml === void 0) {
          throw new Error("`transformElementContent()` can't return `undefined`");
        }
      }
    }
  }
  if (innerXml) {
    return getOpeningTagMarkup(tagName, attributes) + innerXml + getClosingTagMarkup(tagName);
  } else {
    return getSelfClosingTagMarkup(tagName, attributes);
  }
}
var NO_ATTRIBUTES = {};

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/workbook.xml.js
function generateWorkbookXml(_ref) {
  var sheetIdsAndNames = _ref.sheetIdsAndNames, features = _ref.features, sheetsOptions = _ref.sheetsOptions;
  var tag = function tag2(tagName, attributes, innerXml, index) {
    return getElementXml("xl/workbook.xml", tagName, attributes, innerXml, index, EMPTY_OBJECT, sheetsOptions, features);
  };
  var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mx="http://schemas.microsoft.com/office/mac/excel/2008/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">' + // The order of elements is dictated by the XLSX spec.
  //
  // <workbookPr/>
  tag("workbookPr") + // <bookViews/>
  tag("bookViews", null, tag("workbookView", null, null, 0)) + // <sheets/>
  tag("sheets", null, sheetIdsAndNames.map(function(_ref2, i2) {
    var sheetId = _ref2.sheetId, sheetName = _ref2.sheetName;
    return tag("sheet", {
      "r:id": "rId".concat(sheetId),
      sheetId,
      name: sheetName
    }, null, i2);
  }).join("")) + // <definedNames/>
  tag("definedNames") + // <calcPr/>
  tag("calcPr") + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/workbook.xml", features, sheetsOptions) + "</workbook>";
  xml = transformContent(xml, "xl/workbook.xml", features, sheetsOptions);
  return xml;
}
var EMPTY_OBJECT = {};

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/workbook.xml.rels.js
function generateWorkbookXmlRels(_ref) {
  var sheetIds = _ref.sheetIds, features = _ref.features, sheetsOptions = _ref.sheetsOptions;
  var xml = '<?xml version="1.0" ?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheetIds.map(function(id) {
    return '<Relationship Id="rId'.concat(id, '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet').concat(id, '.xml"/>');
  }).join("") + '<Relationship Id="rId'.concat(sheetIds.length + 1, '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>') + '<Relationship Id="rId'.concat(sheetIds.length + 2, '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>') + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/_rels/workbook.xml.rels", features, sheetsOptions) + "</Relationships>";
  xml = transformContent(xml, "xl/_rels/workbook.xml.rels", features, sheetsOptions);
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/rels.js
function generateRelsXml(_ref) {
  var features = _ref.features, sheetsOptions = _ref.sheetsOptions;
  var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId-workbook-1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("_rels/.rels", features, sheetsOptions) + "</Relationships>";
  xml = transformContent(xml, "_rels/.rels", features, sheetsOptions);
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/[Content_Types].xml.js
function generateContentTypesXml(_ref) {
  var sheetIds = _ref.sheetIds, features = _ref.features, sheetsOptions = _ref.sheetsOptions;
  var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default ContentType="application/xml" Extension="xml"/><Default ContentType="application/vnd.openxmlformats-package.relationships+xml" Extension="rels"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" PartName="/xl/workbook.xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml" PartName="/xl/sharedStrings.xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml" PartName="/xl/styles.xml"/>' + sheetIds.map(function(sheetId) {
    return '<Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" PartName="/xl/worksheets/sheet'.concat(sheetId, '.xml"/>');
  }).join("") + sheetIds.map(function(sheetId) {
    return getDrawingContentTypeXml(sheetId);
  }).join("") + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("[Content_Types].xml", features, sheetsOptions) + "</Types>";
  xml = transformContent(xml, "[Content_Types].xml", features, sheetsOptions);
  return xml;
}
function getDrawingContentTypeXml(sheetId) {
  return '<Override ContentType="application/vnd.openxmlformats-officedocument.drawing+xml" PartName="/xl/drawings/drawing'.concat(sheetId, '.xml"/>');
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/drawing.xml.js
function generateDrawingXml(_ref) {
  var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId, sheetOptions = _ref.sheetOptions, features = _ref.features;
  var xml = DRAWING_XML_START + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/drawings/drawing{id}.xml", features, sheetOptions, {
    sheetIndex,
    sheetId
  }) + DRAWING_XML_END;
  xml = transformContent(xml, "xl/drawings/drawing{id}.xml", features, sheetOptions, {
    sheetIndex,
    sheetId
  });
  return xml;
}
var DRAWING_XML_START = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">';
var DRAWING_XML_END = "</xdr:wsDr>";

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/drawing.xml.rels.js
function generateDrawingXmlRels(_ref) {
  var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId, sheetOptions = _ref.sheetOptions, features = _ref.features;
  var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/drawings/_rels/drawing{id}.xml.rels", features, sheetOptions, {
    sheetIndex,
    sheetId
  }) + "</Relationships>";
  xml = transformContent(xml, "xl/drawings/_rels/drawing{id}.xml.rels", features, sheetOptions, {
    sheetIndex,
    sheetId
  });
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getCellAddress.js
function getCellAddress(rowIndex, columnIndex) {
  return "".concat(getAlphabeticCodeForNumber(columnIndex + 1)).concat(rowIndex + 1);
}
var LETTERS_COUNT = 26;
function getAlphabeticCodeForNumber(number3) {
  var letterIndex = (number3 - 1) % LETTERS_COUNT;
  var higherOrderLettersNumber = Math.floor((number3 - 1) / LETTERS_COUNT);
  var letter = String.fromCharCode(letterIndex + 97).toUpperCase();
  if (higherOrderLettersNumber === 0) {
    return letter;
  }
  return getAlphabeticCodeForNumber(higherOrderLettersNumber) + letter;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/dimension.js
function _slicedToArray(r, e) {
  return _arrayWithHoles(r) || _iterableToArrayLimit(r, e) || _unsupportedIterableToArray4(r, e) || _nonIterableRest();
}
function _nonIterableRest() {
  throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray4(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray4(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray4(r, a) : void 0;
  }
}
function _arrayLikeToArray4(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function _iterableToArrayLimit(r, l) {
  var t = null == r ? null : "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (null != t) {
    var e, n, i2, u, a = [], f = true, o = false;
    try {
      if (i2 = (t = t.call(r)).next, 0 === l) {
        if (Object(t) !== t) return;
        f = false;
      } else for (; !(f = (e = i2.call(t)).done) && (a.push(e.value), a.length !== l); f = true) ;
    } catch (r2) {
      o = true, n = r2;
    } finally {
      try {
        if (!f && null != t["return"] && (u = t["return"](), Object(u) !== u)) return;
      } finally {
        if (o) throw n;
      }
    }
    return a;
  }
}
function _arrayWithHoles(r) {
  if (Array.isArray(r)) return r;
}
function generateDimension(tag, sheetData) {
  var _getDimensions = getDimensions(sheetData), _getDimensions2 = _slicedToArray(_getDimensions, 2), rowCount = _getDimensions2[0], columnCount = _getDimensions2[1];
  return '<dimension ref="'.concat(getCellAddress(0, 0), ":").concat(getCellAddress(rowCount - 1, columnCount - 1), '"/>');
}
function getDimensions(sheetData) {
  var rowCount = sheetData.length;
  var columnCount = 0;
  var rowIndex = 0;
  while (rowIndex < rowCount) {
    if (columnCount < sheetData[rowIndex].length) {
      columnCount = sheetData[rowIndex].length;
    }
    rowIndex++;
  }
  return [rowCount, columnCount];
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/sheetViews.js
function generateSheetViews(tag, viewProperties, sheetIndex) {
  if (!hasView(viewProperties)) {
    return "";
  }
  var showGridLines = viewProperties.showGridLines, rightToLeft = viewProperties.rightToLeft, zoomScale = viewProperties.zoomScale;
  var sheetViewAttributes = {
    tabSelected: sheetIndex === 0 ? 1 : 0,
    // The first sheet is selected by default.
    workbookViewId: 0
  };
  if (showGridLines === false) {
    sheetViewAttributes.showGridLines = false;
  }
  if (rightToLeft) {
    sheetViewAttributes.rightToLeft = 1;
  }
  if (typeof zoomScale === "number") {
    sheetViewAttributes.zoomScale = Math.round(zoomScale * 100);
  }
  var sheetViewXml = tag("sheetView", sheetViewAttributes, null, 0);
  return tag("sheetViews", null, sheetViewXml);
}
function hasView(_ref) {
  var showGridLines = _ref.showGridLines, rightToLeft = _ref.rightToLeft, zoomScale = _ref.zoomScale;
  return showGridLines === false || rightToLeft || typeof zoomScale === "number";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/column.js
function generateColumnDescription(tag, column, index) {
  if (!column) {
    return "";
  }
  var width = column.width;
  if (!width) {
    return "";
  }
  var columnNumber = index + 1;
  var attributes = {
    min: columnNumber,
    max: columnNumber,
    width,
    customWidth: 1
  };
  return tag("col", attributes, null, index);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/columns.js
function generateColumnsDescription(tag, columns) {
  if (columns) {
    var columnsXml = columns.map(function(column, index) {
      return generateColumnDescription(tag, column, index);
    }).join("");
    if (columnsXml) {
      return tag("cols", null, columnsXml);
    }
  }
  return "";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/sanitizeTextContent.js
function sanitizeTextContent(textContent) {
  if (typeof textContent !== "string") {
    throw new TypeError("Argument must be a string");
  }
  textContent = removeInvalidXmlCharacters(textContent);
  return escapeXmlSpecialCharacters(textContent, {
    isAttributeValue: false
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/convertDateToSerialNumber.js
var daysBeforeUnixEpoch = 70 * 365 + 19;
var hour = 60 * 60 * 1e3;
var day = 24 * hour;
function convertDateToSerialNumber(date2) {
  return date2.getTime() / day + daysBeforeUnixEpoch;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/cell.js
function _slicedToArray2(r, e) {
  return _arrayWithHoles2(r) || _iterableToArrayLimit2(r, e) || _unsupportedIterableToArray5(r, e) || _nonIterableRest2();
}
function _nonIterableRest2() {
  throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray5(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray5(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray5(r, a) : void 0;
  }
}
function _arrayLikeToArray5(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function _iterableToArrayLimit2(r, l) {
  var t = null == r ? null : "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (null != t) {
    var e, n, i2, u, a = [], f = true, o = false;
    try {
      if (i2 = (t = t.call(r)).next, 0 === l) {
        if (Object(t) !== t) return;
        f = false;
      } else for (; !(f = (e = i2.call(t)).done) && (a.push(e.value), a.length !== l); f = true) ;
    } catch (r2) {
      o = true, n = r2;
    } finally {
      try {
        if (!f && null != t["return"] && (u = t["return"](), Object(u) !== u)) return;
      } finally {
        if (o) throw n;
      }
    }
    return a;
  }
}
function _arrayWithHoles2(r) {
  if (Array.isArray(r)) return r;
}
function generateCell(tag, _ref, index, rowIndex) {
  var value = _ref.value, type = _ref.type, cellStyleId = _ref.cellStyleId, findOrCreateSharedString = _ref.findOrCreateSharedString;
  if (value === null) {
    if (cellStyleId === void 0) {
      return "";
    }
  }
  var getCellCoordinatesInfo = function getCellCoordinatesInfo2() {
    return " in row ".concat(rowIndex + 1, " colum ").concat(index + 1);
  };
  var throwInvalidCellTypeError = function throwInvalidCellTypeError2(type2) {
    throw new Error("Invalid cell type".concat(getCellCoordinatesInfo(), ": ").concat(type2 && type2.name || type2));
  };
  var cellAttributes = {
    // Cell address. Example: "A1", "B2", etc.
    r: getCellAddress(rowIndex, index)
  };
  if (cellStyleId !== void 0) {
    cellAttributes.s = String(cellStyleId);
  }
  if (value === null) {
    return tag("c", cellAttributes, null, index);
  }
  if (type === Date && cellStyleId === void 0) {
    throw new Error("No `format` for `Date`".concat(getCellCoordinatesInfo(), ". Perhaps set a global `dateFormat`"));
  }
  var valueTextContent = getValueTextContent(type, value, findOrCreateSharedString, getCellCoordinatesInfo, throwInvalidCellTypeError);
  var typeAttribute = getTypeAttribute(type, throwInvalidCellTypeError);
  if (typeAttribute) {
    cellAttributes.t = typeAttribute;
  }
  var _getOpeningAndClosing = getOpeningAndClosingTags(type), _getOpeningAndClosing2 = _slicedToArray2(_getOpeningAndClosing, 2), valueOpeningTags = _getOpeningAndClosing2[0], valueClosingTags = _getOpeningAndClosing2[1];
  var cellXml = valueOpeningTags + valueTextContent + valueClosingTags;
  return tag("c", cellAttributes, cellXml, index);
}
function getTypeAttribute(type, throwInvalidCellTypeError) {
  switch (type) {
    case String:
      return "s";
    // I don't know why did I comment out the use of "inlineStr" XLSX type.
    // Perhaps there were some issues with it. Or perhaps there weren't and everyone else just uses "s".
    // // "inlineStr" type is used instead of "s" to avoid creating a "shared strings" index.
    // return 'inlineStr'
    case Number:
      return;
    case Date:
      return;
    case Boolean:
      return "b";
    case "Formula":
      return;
    default:
      throwInvalidCellTypeError(type);
  }
}
function getValueTextContent(type, value, findOrCreateSharedString, getCellCoordinatesInfo, throwInvalidCellTypeError) {
  var throwInvalidCellValueTypeError = function throwInvalidCellValueTypeError2(expected) {
    throw new Error("Invalid cell value".concat(getCellCoordinatesInfo(), ": ").concat(value, ". Expected a ").concat(expected));
  };
  switch (type) {
    case String:
      if (typeof value === "string") {
        return findOrCreateSharedString(value);
      }
      throwInvalidCellValueTypeError("string");
    case Number:
      if (typeof value === "number") {
        return String(value);
      }
      throwInvalidCellValueTypeError("number");
    case Date:
      if (value instanceof Date) {
        return String(convertDateToSerialNumber(value));
      }
      throwInvalidCellValueTypeError("Date");
    case Boolean:
      if (typeof value === "boolean") {
        return value ? "1" : "0";
      }
      throwInvalidCellValueTypeError("boolean");
    case "Formula":
      if (typeof value === "string") {
        return sanitizeTextContent(value);
      }
      throwInvalidCellValueTypeError("string");
    default:
      throwInvalidCellTypeError(type);
  }
}
var TAG_BRACKET_LEFT_REGEXP = /</g;
function getOpeningAndClosingTags(type) {
  var openingTags = getOpeningTags(type);
  return [
    // Opening tags.
    openingTags,
    // Closing tags.
    openingTags.replace(TAG_BRACKET_LEFT_REGEXP, "</")
  ];
}
function getOpeningTags(type) {
  switch (type) {
    // case 'inlineStr':
    //   return '<is><t>'
    case "Formula":
      return "<f>";
    default:
      return "<v>";
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/hasAlignment.js
function hasAlignment(_ref) {
  var align = _ref.align, alignVertical = _ref.alignVertical, textRotation = _ref.textRotation, indent = _ref.indent, wrap = _ref.wrap;
  return Boolean(align || alignVertical || typeof textRotation === "number" || indent || wrap);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/hasBorder.js
function hasBorder(_ref) {
  var borderColor = _ref.borderColor, borderStyle = _ref.borderStyle, leftBorderColor = _ref.leftBorderColor, leftBorderStyle = _ref.leftBorderStyle, rightBorderColor = _ref.rightBorderColor, rightBorderStyle = _ref.rightBorderStyle, topBorderColor = _ref.topBorderColor, topBorderStyle = _ref.topBorderStyle, bottomBorderColor = _ref.bottomBorderColor, bottomBorderStyle = _ref.bottomBorderStyle;
  return Boolean(borderColor || borderStyle || leftBorderColor || leftBorderStyle || rightBorderColor || rightBorderStyle || topBorderColor || topBorderStyle || bottomBorderColor || bottomBorderStyle);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/hasFill.js
function hasFill(_ref) {
  var backgroundColor = _ref.backgroundColor, fillPatternStyle = _ref.fillPatternStyle, fillPatternColor = _ref.fillPatternColor;
  return Boolean(backgroundColor || fillPatternStyle && fillPatternColor);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/hasFont.js
function hasFont(_ref) {
  var fontFamily = _ref.fontFamily, fontSize = _ref.fontSize, fontWeight = _ref.fontWeight, fontStyle = _ref.fontStyle, textDecoration = _ref.textDecoration, textColor = _ref.textColor;
  return Boolean(fontFamily || typeof fontSize === "number" || fontWeight || fontStyle || textDecoration && Object.keys(textDecoration).length > 0 || textColor);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/helpers/getCellStyleProperties.js
function getCellStyleProperties(cell, features) {
  var align = cell.align, alignVertical = cell.alignVertical, textRotation = cell.textRotation, indent = cell.indent, wrap = cell.wrap, fontFamily = cell.fontFamily, fontSize = cell.fontSize, fontWeight = cell.fontWeight, fontStyle = cell.fontStyle, textDecoration = cell.textDecoration, textColor = cell.textColor, backgroundColor = cell.backgroundColor, fillPatternStyle = cell.fillPatternStyle, fillPatternColor = cell.fillPatternColor, borderColor = cell.borderColor, borderStyle = cell.borderStyle, leftBorderColor = cell.leftBorderColor, leftBorderStyle = cell.leftBorderStyle, rightBorderColor = cell.rightBorderColor, rightBorderStyle = cell.rightBorderStyle, topBorderColor = cell.topBorderColor, topBorderStyle = cell.topBorderStyle, bottomBorderColor = cell.bottomBorderColor, bottomBorderStyle = cell.bottomBorderStyle;
  if (hasAlignment({
    align,
    alignVertical,
    textRotation,
    indent,
    wrap
  }) || hasFont({
    fontFamily,
    fontSize,
    fontWeight,
    fontStyle,
    textDecoration,
    textColor
  }) || hasFill({
    backgroundColor,
    fillPatternStyle,
    fillPatternColor
  }) || hasBorder({
    borderColor,
    borderStyle,
    leftBorderColor,
    leftBorderStyle,
    rightBorderColor,
    rightBorderStyle,
    topBorderColor,
    topBorderStyle,
    bottomBorderColor,
    bottomBorderStyle
  })) {
    return omitUndefinedProperties({
      // alignment
      align,
      alignVertical,
      textRotation,
      indent,
      wrap,
      // font
      fontFamily,
      fontSize,
      fontWeight,
      fontStyle,
      textDecoration,
      textColor,
      // fill
      backgroundColor,
      fillPatternStyle,
      fillPatternColor,
      // border
      borderColor,
      borderStyle,
      leftBorderColor,
      leftBorderStyle,
      rightBorderColor,
      rightBorderStyle,
      topBorderColor,
      topBorderStyle,
      bottomBorderColor,
      bottomBorderStyle
    });
  }
}
function omitUndefinedProperties(object2) {
  var filteredObject = {};
  for (var key in object2) {
    if (object2[key] !== void 0) {
      filteredObject[key] = object2[key];
    }
  }
  return filteredObject;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/isObject.js
var objectConstructor = {}.constructor;
function isObject2(object2) {
  return object2 !== void 0 && object2 !== null && object2.constructor === objectConstructor;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/isCellObject.js
function isCellObject(cell) {
  return isObject2(cell);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/row.js
function _typeof(o) {
  "@babel/helpers - typeof";
  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof(o);
}
function ownKeys(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys(Object(t), true).forEach(function(r2) {
      _defineProperty(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _defineProperty(e, r, t) {
  return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e;
}
function _toPropertyKey(t) {
  var i2 = _toPrimitive(t, "string");
  return "symbol" == _typeof(i2) ? i2 : i2 + "";
}
function _toPrimitive(t, r) {
  if ("object" != _typeof(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i2 = e.call(t, r || "default");
    if ("object" != _typeof(i2)) return i2;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
function _createForOfIteratorHelperLoose4(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray6(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray6(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray6(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray6(r, a) : void 0;
  }
}
function _arrayLikeToArray6(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function generateRow(tag, row, index, parameters) {
  var rowHeight2;
  for (var _iterator2 = _createForOfIteratorHelperLoose4(row), _step2; !(_step2 = _iterator2()).done; ) {
    var cell = _step2.value;
    if (isCellObject(cell)) {
      if (cell.height) {
        if (rowHeight2 === void 0 || rowHeight2 < cell.height) {
          rowHeight2 = cell.height;
        }
      }
    }
  }
  var rowIndex = index;
  var cellXmls = row.map(function(cell2, index2) {
    return getCellXml(tag, cell2, index2, rowIndex, parameters);
  });
  var rowAttributes = {
    // Add an optional `r` attribute, which represents a 1-based row number.
    r: index + 1
  };
  if (rowHeight2) {
    rowAttributes.ht = rowHeight2;
    rowAttributes.customHeight = 1;
  }
  return tag("row", rowAttributes, cellXmls.join(""), index);
}
function getCellXml(tag, cell, index, rowIndex, _ref) {
  var findOrCreateCellStyle = _ref.findOrCreateCellStyle, findOrCreateSharedString = _ref.findOrCreateSharedString, hasDefaultFont = _ref.hasDefaultFont, dateFormat = _ref.dateFormat, features = _ref.features;
  if (isEmpty(cell)) {
    return "";
  }
  var cellObject = isCellObject(cell) ? cell : {
    value: cell
  };
  var cellStyleProperties = getCellStyleProperties(cellObject, features);
  var type = cellObject.type, value = cellObject.value, format = cellObject.format;
  if (isEmpty(value)) {
    value = null;
  } else {
    if (type === void 0) {
      type = detectValueType(value);
      if (type === void 0) {
        type = String;
        value = String(value);
      }
    }
  }
  if (format) {
    var getCellCoordinatesInfo = function getCellCoordinatesInfo2() {
      return " in row ".concat(rowIndex + 1, " column ").concat(index + 1);
    };
    if (type !== Date && type !== Number && type !== String && type !== "Formula") {
      throw new Error("`format` not supported for cell".concat(getCellCoordinatesInfo()));
    }
    if (type === String && format !== "@") {
      throw new Error("Unsupported `format` for text cell".concat(getCellCoordinatesInfo(), ": ").concat(format));
    }
  } else {
    if (type === Date) {
      format = dateFormat;
    }
  }
  var hasFormat = Boolean(format);
  var hasCellStyle = Boolean(cellStyleProperties);
  var cellStyleId;
  if (hasDefaultFont || hasFormat || hasCellStyle) {
    cellStyleId = findOrCreateCellStyle(_objectSpread({
      format
    }, cellStyleProperties));
  }
  return generateCell(tag, {
    value,
    type,
    cellStyleId,
    findOrCreateSharedString
  }, index, rowIndex);
}
function isEmpty(value) {
  return value === void 0 || value === null || value === "";
}
function detectValueType(value) {
  switch (_typeof(value)) {
    case "string":
      return String;
    case "number":
      return Number;
    case "boolean":
      return Boolean;
    default:
      if (value instanceof Date) {
        return Date;
      }
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/sheetData.js
function generateSheetData(tag, sheetData, parameters) {
  var sheetDataXml = sheetData.map(function(row, index) {
    return generateRow(tag, row, index, parameters);
  }).join("");
  return tag("sheetData", null, sheetDataXml);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/processMergedCells.js
function processMergedCells(sheetData, features) {
  var mergedCells = [];
  var _cloneSheetData = function cloneSheetData() {
    sheetData = sheetData.slice();
    var i2 = 0;
    while (i2 < sheetData.length) {
      sheetData[i2] = sheetData[i2].slice();
      i2++;
    }
    _cloneSheetData = function cloneSheetData2() {
      return sheetData;
    };
    return sheetData;
  };
  var rowIndex = 0;
  while (rowIndex < sheetData.length) {
    var row = sheetData[rowIndex];
    var columnIndex = 0;
    while (columnIndex < row.length) {
      var cell = row[columnIndex];
      if (cell) {
        var _cell$rowSpan = cell.rowSpan, rowSpan2 = _cell$rowSpan === void 0 ? 1 : _cell$rowSpan;
        var columnSpan = typeof cell.span === "number" ? cell.span : cell.columnSpan;
        if (typeof columnSpan !== "number") {
          columnSpan = 1;
        }
        if (columnSpan > 1 || rowSpan2 > 1) {
          processSpanningCells(sheetData, rowIndex, columnIndex, columnSpan, rowSpan2, _cloneSheetData, features);
          mergedCells.push([[rowIndex, columnIndex], [rowIndex + (rowSpan2 ? rowSpan2 - 1 : 0), columnIndex + (columnSpan ? columnSpan - 1 : 0)]]);
        }
      }
      columnIndex++;
    }
    rowIndex++;
  }
  return {
    sheetData,
    mergedCells
  };
}
function processSpanningCells(sheetData, rowIndex, columnIndex, columnSpan, rowSpan2, cloneSheetData, features) {
  var cellStyleProperties = getCellStyleProperties(sheetData[rowIndex][columnIndex], features);
  if (cellStyleProperties) {
    sheetData = cloneSheetData();
  }
  var i2 = rowIndex;
  while (i2 <= rowIndex + (rowSpan2 - 1)) {
    var j = columnIndex;
    while (j <= columnIndex + (columnSpan - 1)) {
      var cell = sheetData[i2][j];
      if (i2 > rowIndex || j > columnIndex) {
        if (cell !== null && cell !== void 0) {
          throw new Error("When a cell has `columnSpan` or `rowSpan`, any overshadowed cells must be `null` or `undefined`. Cell in row ".concat(rowIndex + 1, " column ").concat(columnIndex + 1, " has `columnSpan` ").concat(columnSpan, " and `rowSpan` ").concat(rowSpan2, ". Cell in row ").concat(i2 + 1, " column ").concat(j + 1, " is neither `null` nor `undefined`: ").concat(JSON.stringify(cell)));
        }
        if (cellStyleProperties) {
          sheetData[i2][j] = cellStyleProperties;
        }
      }
      j++;
    }
    i2++;
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/mergedCellsDescription.js
function _slicedToArray3(r, e) {
  return _arrayWithHoles3(r) || _iterableToArrayLimit3(r, e) || _unsupportedIterableToArray7(r, e) || _nonIterableRest3();
}
function _nonIterableRest3() {
  throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray7(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray7(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray7(r, a) : void 0;
  }
}
function _arrayLikeToArray7(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function _iterableToArrayLimit3(r, l) {
  var t = null == r ? null : "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (null != t) {
    var e, n, i2, u, a = [], f = true, o = false;
    try {
      if (i2 = (t = t.call(r)).next, 0 === l) {
        if (Object(t) !== t) return;
        f = false;
      } else for (; !(f = (e = i2.call(t)).done) && (a.push(e.value), a.length !== l); f = true) ;
    } catch (r2) {
      o = true, n = r2;
    } finally {
      try {
        if (!f && null != t["return"] && (u = t["return"](), Object(u) !== u)) return;
      } finally {
        if (o) throw n;
      }
    }
    return a;
  }
}
function _arrayWithHoles3(r) {
  if (Array.isArray(r)) return r;
}
function generateMergedCellsDescription(tag, mergedCells) {
  if (mergedCells.length === 0) {
    return "";
  }
  var mergeCellsXml = mergedCells.map(function(_ref, index) {
    var _ref2 = _slicedToArray3(_ref, 2), from = _ref2[0], to = _ref2[1];
    var ref = getCellAddress(from[0], from[1]) + ":" + getCellAddress(to[0], to[1]);
    return tag("mergeCell", {
      ref
    }, null, index);
  }).join("");
  return tag("mergeCells", {
    count: mergedCells.length
  }, mergeCellsXml);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/pageMargins.js
function generatePageMargins(tag, _ref) {
  var orientation = _ref.orientation;
  if (orientation) {
    var marginLeft = 0.7;
    var marginRight = 0.7;
    var marginTop = 0.75;
    var marginBottom = 0.75;
    var header = 0.3;
    var footer = 0.3;
    return tag("pageMargins", {
      left: marginLeft,
      right: marginRight,
      top: marginTop,
      bottom: marginBottom,
      header,
      footer
    });
  }
  return "";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/pageSetup.js
function generatePageSetup(tag, _ref) {
  var orientation = _ref.orientation;
  if (orientation) {
    var paperSize = 9;
    return tag("pageSetup", {
      paperSize,
      orientation: sanitizeAttributeValue(orientation)
    });
  }
  return "";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/drawingReference.js
function generateDrawingReference(tag) {
  return tag("drawing", {
    "r:id": "rId-drawing-1"
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml/sheet.xml.js
function generateSheetXml(sheetXmlParameters, _ref, features) {
  var streaming = _ref.streaming;
  var sheetData_ = sheetXmlParameters.sheetData, sheetOptions = sheetXmlParameters.sheetOptions, sheetIndex = sheetXmlParameters.sheetIndex, sheetId = sheetXmlParameters.sheetId, hasDefaultFont = sheetXmlParameters.hasDefaultFont, findOrCreateCellStyle = sheetXmlParameters.findOrCreateCellStyle, findOrCreateSharedString = sheetXmlParameters.findOrCreateSharedString;
  var columns = sheetOptions.columns, dateFormat = sheetOptions.dateFormat, orientation = sheetOptions.orientation, showGridLines = sheetOptions.showGridLines, rightToLeft = sheetOptions.rightToLeft, zoomScale = sheetOptions.zoomScale;
  var _processMergedCells = processMergedCells(sheetData_, {
    features
  }), sheetData = _processMergedCells.sheetData, mergedCells = _processMergedCells.mergedCells;
  var tagFunctionProperties = {
    sheetIndex,
    sheetId
  };
  var tag = function tag2(tagName, attributes, innerXml, index) {
    return getElementXml("xl/worksheets/sheet{id}.xml", tagName, attributes, innerXml, index, tagFunctionProperties, sheetOptions, features);
  };
  var xml = '<?xml version="1.0" ?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:mx="http://schemas.microsoft.com/office/mac/excel/2008/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">' + // The order of elements is dictated by the XLSX spec.
  //
  // `<dimension/>`
  generateDimension(tag, sheetData) + // `<sheetViews/>`
  generateSheetViews(tag, {
    showGridLines,
    rightToLeft,
    zoomScale
  }, sheetIndex) + // `<cols/>`
  generateColumnsDescription(tag, columns) + // `<sheetData/>`
  (streaming ? "<sheetData></sheetData>" : generateSheetData(tag, sheetData, {
    findOrCreateCellStyle,
    findOrCreateSharedString,
    hasDefaultFont,
    dateFormat,
    features
  })) + // `<mergeCells/>`
  generateMergedCellsDescription(tag, mergedCells) + // `<pageMargins/>`
  generatePageMargins(tag, {
    orientation
  }) + // `<pageSetup/>`
  generatePageSetup(tag, {
    orientation
  }) + // `<drawing/>`
  generateDrawingReference(tag) + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/worksheets/sheet{id}.xml", features, sheetOptions, {
    sheetIndex,
    sheetId
  }) + "</worksheet>";
  xml = transformContent(xml, "xl/worksheets/sheet{id}.xml", features, sheetOptions, {
    sheetIndex,
    sheetId
  });
  if (streaming) {
    var sheetDataOpeningTagIndex = xml.indexOf("<sheetData></sheetData>");
    if (sheetDataOpeningTagIndex < 0) {
      throw new Error("Unexpected <sheetData/>");
    }
    var sheetDataClosingTagIndex = sheetDataOpeningTagIndex + "<sheetData>".length;
    return {
      xmlBeforeRowsXml: xml.slice(0, sheetDataClosingTagIndex),
      xmlAfterRowsXml: xml.slice(sheetDataClosingTagIndex),
      rowCount: sheetData.length,
      getRowXml: function getRowXml(rowIndex) {
        if (rowIndex < 0 || rowIndex >= sheetData.length) {
          throw new Error("Row index out of bounds: ".concat(rowIndex));
        }
        return generateRow(tag, sheetData[rowIndex], rowIndex, {
          findOrCreateCellStyle,
          findOrCreateSharedString,
          hasDefaultFont,
          dateFormat,
          features
        });
      }
    };
  }
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sheet.xml.rels.js
function generateSheetXmlRels(_ref) {
  var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId, sheetOptions = _ref.sheetOptions, features = _ref.features;
  var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + // Each sheet has at most one "drawing", so a globally-unique drawing ID is assumed to be the sheet ID.
  getDrawingRelationshipXml(sheetId) + // Apply any plugins that insert additional content to this XML.
  getAdditionalContent("xl/worksheets/_rels/sheet{id}.xml.rels", features, sheetOptions, {
    sheetIndex,
    sheetId
  }) + "</Relationships>";
  xml = transformContent(xml, "xl/worksheets/_rels/sheet{id}.xml.rels", features, sheetOptions, {
    sheetIndex,
    sheetId
  });
  return xml;
}
function getDrawingRelationshipXml(sheetId) {
  return '<Relationship Id="rId-drawing-1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing'.concat(sheetId, '.xml"/>');
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/sharedStrings.xml.js
function _createForOfIteratorHelperLoose5(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray8(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray8(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray8(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray8(r, a) : void 0;
  }
}
function _arrayLikeToArray8(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function generateSharedStringsXml(sharedStrings) {
  var xml = '<?xml version="1.0"?>';
  xml += '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  for (var _iterator2 = _createForOfIteratorHelperLoose5(sharedStrings), _step2; !(_step2 = _iterator2()).done; ) {
    var string3 = _step2.value;
    var attributes = string3.trim().length === string3.length ? "" : ' xml:space="preserve"';
    xml += "<si><t".concat(attributes, ">");
    xml += sanitizeTextContent(string3);
    xml += "</t></si>";
  }
  xml += "</sst>";
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getXlsxColorForHexColor.js
function getXlsxColorForHexColor(color) {
  if (color[0] !== "#") {
    throw new Error('Color must start with "#": '.concat(color));
  }
  return "FF".concat(color.slice("#".length).toUpperCase());
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getFillXml.js
function getFillXml(fill) {
  var _ref = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {}, conditionalFormatting = _ref.conditionalFormatting;
  var backgroundColor = fill.backgroundColor, fillPatternStyle = fill.fillPatternStyle, fillPatternColor = fill.fillPatternColor;
  var isSolidFill = !fillPatternStyle || fillPatternStyle === "solid";
  if (!hasFill(fill)) {
    return '<fill><patternFill patternType="none"/></fill>';
  }
  var xml = "<fill>";
  xml += '<patternFill patternType="'.concat(isSolidFill ? "solid" : fillPatternStyle, '">');
  xml += '<fgColor rgb="'.concat(sanitizeAttributeValue(getXlsxColorForHexColor(isSolidFill ? backgroundColor : fillPatternColor)), '"/>');
  xml += "<bgColor ".concat(isSolidFill && !conditionalFormatting ? 'indexed="64"' : 'rgb="' + sanitizeAttributeValue(getXlsxColorForHexColor(backgroundColor)) + '"', "/>");
  xml += "</patternFill>";
  xml += "</fill>";
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getBorderXml.js
function getBorderXml(_ref) {
  var borderColor = _ref.borderColor, borderStyle = _ref.borderStyle, leftBorderColor = _ref.leftBorderColor, leftBorderStyle = _ref.leftBorderStyle, rightBorderColor = _ref.rightBorderColor, rightBorderStyle = _ref.rightBorderStyle, topBorderColor = _ref.topBorderColor, topBorderStyle = _ref.topBorderStyle, bottomBorderColor = _ref.bottomBorderColor, bottomBorderStyle = _ref.bottomBorderStyle;
  var left = {
    style: leftBorderStyle || borderStyle,
    color: leftBorderColor || borderColor
  };
  var right = {
    style: rightBorderStyle || borderStyle,
    color: rightBorderColor || borderColor
  };
  var top = {
    style: topBorderStyle || borderStyle,
    color: topBorderColor || borderColor
  };
  var bottom = {
    style: bottomBorderStyle || borderStyle,
    color: bottomBorderColor || borderColor
  };
  var xml = "<border>";
  xml += getSideBorderXml("left", left);
  xml += getSideBorderXml("right", right);
  xml += getSideBorderXml("top", top);
  xml += getSideBorderXml("bottom", bottom);
  xml += "<diagonal/>";
  xml += "</border>";
  return xml;
}
function getSideBorderXml(side, _ref2) {
  var style = _ref2.style, color = _ref2.color;
  if (color && !style) {
    style = "thin";
  }
  var hasChildren = Boolean(color);
  return "<".concat(side) + (style ? ' style="'.concat(sanitizeAttributeValue(style), '"') : "") + (hasChildren ? ">" : "/>") + (color ? '<color rgb="'.concat(sanitizeAttributeValue(getXlsxColorForHexColor(color)), '"/>') : "") + (hasChildren ? "</".concat(side, ">") : "");
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getFontXml.js
function getFontXml(font) {
  var _ref = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {}, isDefaultGenericFont = _ref.isDefaultGenericFont;
  var fontFamily = font.fontFamily, fontSize = font.fontSize, fontWeight = font.fontWeight, fontStyle = font.fontStyle, textDecoration = font.textDecoration, textColor = font.textColor;
  var xml = "<font>";
  if (fontFamily) {
    xml += '<name val="'.concat(sanitizeAttributeValue(fontFamily), '"/>');
  }
  if (typeof fontSize === "number") {
    xml += '<sz val="'.concat(fontSize, '"/>');
  }
  xml += '<family val="2"/>';
  if (!(fontFamily || typeof fontSize === "number")) {
    xml += '<scheme val="minor"/>';
  }
  if (fontWeight === "bold") {
    xml += "<b/>";
  }
  if (fontStyle === "italic") {
    xml += "<i/>";
  }
  if (textDecoration) {
    if (textDecoration.strikethrough) {
      xml += "<strike/>";
    }
    if (textDecoration.underline) {
      xml += "<u/>";
    } else if (textDecoration.doubleUnderline) {
      xml += '<u val="double"/>';
    }
  }
  if (textColor) {
    xml += '<color rgb="'.concat(sanitizeAttributeValue(getXlsxColorForHexColor(textColor)), '"/>');
  } else {
    xml += '<color theme="1"/>';
  }
  xml += "</font>";
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getAlignmentXml.js
function getAlignmentXml(_ref) {
  var align = _ref.align, alignVertical = _ref.alignVertical, textRotation = _ref.textRotation, indent = _ref.indent, wrap = _ref.wrap;
  return "<alignment" + (align ? ' horizontal="'.concat(sanitizeAttributeValue(align), '"') : "") + (alignVertical ? ' vertical="'.concat(sanitizeAttributeValue(alignVertical), '"') : "") + (textRotation ? ' textRotation="'.concat(getTextRotation(validateTextRotation(textRotation)), '"') : "") + (indent ? ' indent="'.concat(sanitizeAttributeValue(String(indent)), '"') : "") + (wrap ? ' wrapText="1"' : "") + "/>";
}
function validateTextRotation(textRotation) {
  if (!(textRotation >= -90 && textRotation <= 90)) {
    throw new Error("Invalid text rotation angle: ".concat(textRotation, ". Must be -90 to 90"));
  }
  return textRotation;
}
function getTextRotation(textRotation) {
  if (textRotation < 0) {
    return 90 - textRotation;
  }
  return textRotation;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/getBuiltInFormatId.js
function _createForOfIteratorHelperLoose6(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray9(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray9(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray9(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray9(r, a) : void 0;
  }
}
function _arrayLikeToArray9(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function getBuiltInFormatId(formatCode2) {
  return FORMAT_CODE_DICTIONARY[formatCode2];
}
var BUILT_IN_FORMAT_CODES = [
  "General",
  // 0: Default format
  "0",
  // 1: Integer
  "0.00",
  // 2: Two decimal places
  "#,##0",
  // 3: Thousands separator
  "#,##0.00",
  ,
  ,
  ,
  ,
  // Not specified
  "0%",
  // 9: Percentage (integer)
  "0.00%",
  // 10: Percentage (two decimals)
  "0.00E+00",
  // 11: Scientific notation
  "# ?/?",
  // 12: Fraction
  "# ??/??",
  // 13: Fraction
  "mm-dd-yy",
  // 14: Short Date
  "d-mmm-yy",
  // 15: Date
  "d-mmm",
  // 16: Date
  "mmm-yy",
  // 17: Date
  "h:mm AM/PM",
  // 18: Time
  "h:mm:ss AM/PM",
  // 19: Time
  "h:mm",
  // 20: Time
  "h:mm:ss",
  // 21: Time
  "m/d/yy h:mm",
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  // Not specified
  "#,##0 ;(#,##0)",
  // 37: Number with parentheses for negatives
  "#,##0 ;[Red](#,##0)",
  // 38: Red negatives
  "#,##0.00;(#,##0.00)",
  // 39: Two decimals with parentheses for negatives
  "#,##0.00;[Red](#,##0.00)",
  ,
  ,
  ,
  ,
  // Not specified
  "mm:ss",
  // 45: Elapsed / time
  "[h]:mm:ss",
  // 46: Elapsed hours
  "mmss.0",
  // 47: Sub-second time
  "##0.0E+0",
  // 48: Scientific notation
  "@"
  // 49: Text format
];
var BUILT_IN_FORMAT_CODES_ALTERNATIVES_IN_EXCEL = [
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  "m/d/yyyy",
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  "m/d/yyyy h:mm",
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  ,
  "#,##0_);(#,##0)",
  // ID 37: formats numbers as whole integers with thousands separators, wrapping negative numbers in parentheses while reserving matching trailing space on positive numbers for vertical alignment. Difference: Uses _)  (space width of a closing parenthesis) instead of a literal space ( ) for positive alignment.
  "#,##0_);[Red](#,##0)",
  // ID 38: integer format with thousands separators that displays negative numbers in red parentheses. Difference: Uses _) instead of a literal space ( ) for positive alignment.
  "#,##0.00_);(#,##0.00)",
  // ID 39: formats numbers with a thousands separator and two decimal places, wrapping negative numbers in parentheses instead of using a minus sign. Difference: Adds _) padding to the positive section (the spec omits alignment padding entirely).
  "#,##0.00_);[Red](#,##0.00)",
  ,
  ,
  ,
  ,
  ,
  ,
  "mm:ss.0"
  // , // ID 47: displays a numeric time value as two-digit minutes, two-digit seconds, and tenths of a second without a colon separator. Difference: Includes a colon (:) separator between minutes and seconds.
  // ,
  // ,
  // ,
  // ,
  // ,
  // ,
  // ,
  // 'yyyy/mm/dd' // ID 55: Korean locale-specific built-in format. Difference: uses slashes (/) instead of hyphens (-).
];
var FORMAT_CODE_COLLECTIONS = [
  BUILT_IN_FORMAT_CODES,
  BUILT_IN_FORMAT_CODES_ALTERNATIVES_IN_EXCEL
  // ZH_TW_FORMAT_CODES,
  // ZH_CN_FORMAT_CODES,
  // JA_JP_FORMAT_CODES,
  // KO_KR_FORMAT_CODES,
  // TH_TH_FORMAT_CODES
];
var FORMAT_CODE_DICTIONARY = {};
for (_i = 0, _FORMAT_CODE_COLLECTI = FORMAT_CODE_COLLECTIONS; _i < _FORMAT_CODE_COLLECTI.length; _i++) {
  formatCodesCollection = _FORMAT_CODE_COLLECTI[_i];
  formatId = 0;
  for (_iterator = _createForOfIteratorHelperLoose6(formatCodesCollection); !(_step = _iterator()).done; ) {
    formatCode = _step.value;
    if (formatCode) {
      FORMAT_CODE_DICTIONARY[formatCode] = formatId;
    }
    formatId++;
  }
}
var formatCodesCollection;
var formatId;
var formatCode;
var _iterator;
var _step;
var _i;
var _FORMAT_CODE_COLLECTI;

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/initializeStyles.js
function _typeof2(o) {
  "@babel/helpers - typeof";
  return _typeof2 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof2(o);
}
function ownKeys2(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread2(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys2(Object(t), true).forEach(function(r2) {
      _defineProperty2(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys2(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _defineProperty2(e, r, t) {
  return (r = _toPropertyKey2(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e;
}
function _toPropertyKey2(t) {
  var i2 = _toPrimitive2(t, "string");
  return "symbol" == _typeof2(i2) ? i2 : i2 + "";
}
function _toPrimitive2(t, r) {
  if ("object" != _typeof2(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i2 = e.call(t, r || "default");
    if ("object" != _typeof2(i2)) return i2;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
var FORMAT_ID_STARTS_FROM = 164;
function initializeStyles(defaultFont) {
  var formats = [];
  var formatIdByFormat = {};
  var styles = [];
  var stylesIndex = {};
  var fonts = [];
  var fontIdByFontKey = {};
  var fills = [];
  var fillIdByFillKey = {};
  var borders = [];
  var borderIdByBorderKey = {};
  var defaultFontId = fonts.length;
  fontIdByFontKey[getKey(defaultFont)] = defaultFontId;
  fonts.push(defaultFont || {});
  var defaultFill = {};
  fillIdByFillKey[getKey(defaultFill)] = fills.length;
  fills.push(defaultFill);
  var defaultBorder = {};
  borderIdByBorderKey[getKey(defaultBorder)] = borders.length;
  borders.push(defaultBorder);
  var gray125Fill = {
    gray125: true
  };
  fills.push(gray125Fill);
  function findOrCreateCellStyle(cellStyle) {
    var format = cellStyle.format, align = cellStyle.align, alignVertical = cellStyle.alignVertical, textRotation = cellStyle.textRotation, indent = cellStyle.indent, wrap = cellStyle.wrap, fontFamily = cellStyle.fontFamily, fontSize = cellStyle.fontSize, fontWeight = cellStyle.fontWeight, fontStyle = cellStyle.fontStyle, textDecoration = cellStyle.textDecoration, textColor = cellStyle.textColor, backgroundColor = cellStyle.backgroundColor, fillPatternStyle = cellStyle.fillPatternStyle, fillPatternColor = cellStyle.fillPatternColor, borderColor = cellStyle.borderColor, borderStyle = cellStyle.borderStyle, leftBorderColor = cellStyle.leftBorderColor, leftBorderStyle = cellStyle.leftBorderStyle, rightBorderColor = cellStyle.rightBorderColor, rightBorderStyle = cellStyle.rightBorderStyle, topBorderColor = cellStyle.topBorderColor, topBorderStyle = cellStyle.topBorderStyle, bottomBorderColor = cellStyle.bottomBorderColor, bottomBorderStyle = cellStyle.bottomBorderStyle;
    var font = {
      fontFamily,
      fontSize,
      fontWeight,
      fontStyle,
      textDecoration,
      textColor
    };
    var fill = {
      backgroundColor,
      fillPatternStyle,
      fillPatternColor
    };
    var border2 = {
      borderColor,
      borderStyle,
      leftBorderColor,
      leftBorderStyle,
      rightBorderColor,
      rightBorderStyle,
      topBorderColor,
      topBorderStyle,
      bottomBorderColor,
      bottomBorderStyle
    };
    var alignment = {
      align,
      alignVertical,
      textRotation,
      indent,
      wrap
    };
    var formatKey = getKey(format);
    var fontKey = getKey(font);
    var fillKey = getKey(fill);
    var borderKey = getKey(border2);
    var styleKey = getKey(cellStyle);
    var addStyle = function addStyle2() {
      var formatId2;
      if (format) {
        formatId2 = getBuiltInFormatId(format);
        if (formatId2 === void 0) {
          formatId2 = formatIdByFormat[formatKey];
        }
        if (formatId2 === void 0) {
          formatId2 = FORMAT_ID_STARTS_FROM + formats.length;
          formatIdByFormat[formatKey] = formatId2;
          formats.push(format);
        }
      }
      var fontId;
      if (hasFont(font)) {
        fontId = fontIdByFontKey[fontKey];
        if (fontId === void 0) {
          fontId = fonts.length;
          fontIdByFontKey[fontKey] = fontId;
          fonts.push(_objectSpread2(_objectSpread2({}, font), {}, {
            fontSize: font.fontSize || defaultFont && defaultFont.fontSize,
            fontFamily: font.fontFamily || defaultFont && defaultFont.fontFamily
          }));
        }
      } else if (defaultFont) {
        fontId = defaultFontId;
      }
      var fillId;
      if (hasFill(fill)) {
        fillId = fillIdByFillKey[fillKey];
        if (fillId === void 0) {
          fillId = fills.length;
          fillIdByFillKey[fillKey] = fillId;
          fills.push({
            backgroundColor,
            fillPatternStyle,
            fillPatternColor
          });
        }
      }
      var borderId;
      if (hasBorder(border2)) {
        borderId = borderIdByBorderKey[borderKey];
        if (borderId === void 0) {
          borderId = borders.length;
          borderIdByBorderKey[borderKey] = borderId;
          borders.push(border2);
        }
      }
      var styleId = styles.length;
      stylesIndex[styleKey] = styleId;
      styles.push({
        formatId: formatId2,
        fontId,
        fillId,
        borderId,
        alignment
      });
      return styleId;
    };
    if (stylesIndex[styleKey] !== void 0) {
      return stylesIndex[styleKey];
    }
    return addStyle();
  }
  findOrCreateCellStyle({});
  return {
    getCellStyles: function getCellStyles() {
      return {
        formats,
        styles,
        fonts,
        fills,
        borders
      };
    },
    findOrCreateCellStyle
  };
}
function getKey(object2) {
  return JSON.stringify(object2);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/files/styles.xml.js
function _createForOfIteratorHelperLoose7(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray10(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray10(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray10(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray10(r, a) : void 0;
  }
}
function _arrayLikeToArray10(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function generateStylesXml(cellStyles, sheetsOptions, features) {
  var formats = cellStyles.formats, styles = cellStyles.styles, fonts = cellStyles.fonts, fills = cellStyles.fills, borders = cellStyles.borders;
  var xml = '<?xml version="1.0" ?>';
  xml += '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  if (formats.length > 0) {
    xml += '<numFmts count="'.concat(formats.length, '">');
    for (var i2 = 0; i2 < formats.length; i2++) {
      xml += '<numFmt numFmtId="'.concat(FORMAT_ID_STARTS_FROM + i2, '" formatCode="').concat(sanitizeAttributeValue(formats[i2]), '"/>');
    }
    xml += "</numFmts>";
  }
  xml += '<fonts count="'.concat(fonts.length, '">');
  for (var _iterator2 = _createForOfIteratorHelperLoose7(fonts), _step2; !(_step2 = _iterator2()).done; ) {
    var font = _step2.value;
    xml += getFontXml(font);
  }
  xml += "</fonts>";
  xml += '<fills count="'.concat(fills.length, '">');
  for (var _iterator22 = _createForOfIteratorHelperLoose7(fills), _step22; !(_step22 = _iterator22()).done; ) {
    var fill = _step22.value;
    if (fill.gray125) {
      xml += "<fill>";
      xml += '<patternFill patternType="gray125"/>';
      xml += "</fill>";
    } else {
      xml += getFillXml(fill);
    }
  }
  xml += "</fills>";
  xml += '<borders count="'.concat(borders.length, '">');
  for (var _iterator3 = _createForOfIteratorHelperLoose7(borders), _step3; !(_step3 = _iterator3()).done; ) {
    var border2 = _step3.value;
    xml += getBorderXml(border2);
  }
  xml += "</borders>";
  xml += '<cellXfs count="'.concat(styles.length, '">');
  for (var _iterator4 = _createForOfIteratorHelperLoose7(styles), _step4; !(_step4 = _iterator4()).done; ) {
    var cellStyle = _step4.value;
    var fontId = cellStyle.fontId, fillId = cellStyle.fillId, borderId = cellStyle.borderId, alignment = cellStyle.alignment, formatId2 = cellStyle.formatId;
    xml += "<xf " + [
      formatId2 === void 0 ? void 0 : 'numFmtId="'.concat(formatId2, '" applyNumberFormat="1"'),
      fontId === void 0 ? void 0 : 'fontId="'.concat(fontId, '" applyFont="1"'),
      fillId === void 0 ? void 0 : 'fillId="'.concat(fillId, '" applyFill="1"'),
      borderId === void 0 ? void 0 : 'borderId="'.concat(borderId, '" applyBorder="1"'),
      hasAlignment(alignment) ? 'applyAlignment="1"' : void 0
      // 'xfId="0"'
    ].filter(function(_) {
      return _;
    }).join(" ") + ">" + // Possible horizontal alignment values:
    //  left, center, right, fill, justify, center_across, distributed.
    // Possible vertical alignment values:
    //  top, vcenter, bottom, vjustify, vdistributed.
    // https://xlsxwriter.readthedocs.io/format.html#set_align
    (hasAlignment(alignment) ? getAlignmentXml(alignment) : "") + "</xf>";
  }
  xml += "</cellXfs>";
  xml += getAdditionalContent("xl/styles.xml", features, sheetsOptions);
  xml += "</styleSheet>";
  xml = transformContent(xml, "xl/styles.xml", features, sheetsOptions);
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/mapObjectsToDataRows/isColumnsForMapping.js
function isColumnsForMapping(columns) {
  return columns && columns.some(function(column) {
    return typeof (column.cell || column.value) === "function";
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/mapObjectsToDataRows/mapObjectsToDataRows.js
function mapObjectsToDataRows(objects, columns) {
  var headerRow;
  if (columns.some(function(column) {
    return column.header;
  })) {
    headerRow = columns.map(function(_ref) {
      var header = _ref.header;
      return header || null;
    });
  }
  return (headerRow ? [headerRow] : []).concat(objects.map(function(object2, objectIndex) {
    return columns.map(function(_ref2) {
      var cell = _ref2.cell, value = _ref2.value, type = _ref2.type;
      return cell ? cell(object2, objectIndex) : {
        type,
        value: value(object2, objectIndex)
      };
    });
  }));
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/getArguments.js
var _excluded = ["data", "objects"];
function _objectWithoutProperties(e, t) {
  if (null == e) return {};
  var o, r, i2 = _objectWithoutPropertiesLoose(e, t);
  if (Object.getOwnPropertySymbols) {
    var n = Object.getOwnPropertySymbols(e);
    for (r = 0; r < n.length; r++) o = n[r], -1 === t.indexOf(o) && {}.propertyIsEnumerable.call(e, o) && (i2[o] = e[o]);
  }
  return i2;
}
function _objectWithoutPropertiesLoose(r, e) {
  if (null == r) return {};
  var t = {};
  for (var n in r) if ({}.hasOwnProperty.call(r, n)) {
    if (-1 !== e.indexOf(n)) continue;
    t[n] = r[n];
  }
  return t;
}
function getArguments(arg1, arg2, arg3) {
  if (Array.isArray(arg1)) {
    if (isDataRows(arg1)) {
      if (Array.isArray(arg1[0]) && arg1[0].length > 0 && Array.isArray(arg1[0][0])) {
        throw new Error("To write multiple sheets, pass an array of sheet objects");
      }
      return singleSheet(arg1, null, arg2, arg3);
    }
    if (isObject2(arg1[0])) {
      if (isObject2(arg2) && isColumnsForMapping(arg2.columns)) {
        return singleSheet(null, arg1, arg2, arg3);
      }
      return {
        sheets: arg1.map(function(_ref, i2) {
          var data = _ref.data, objects = _ref.objects, sheetOptions = _objectWithoutProperties(_ref, _excluded);
          if (!data) {
            throw new Error("No `data` for sheet #".concat(i2 + 1));
          }
          if (sheetOptions.schema) {
            throw new Error("Rename `schema` parameter to `columns`");
          }
          return {
            data: objects ? mapObjectsToDataRows(objects, sheetOptions.columns) : data,
            // In case of `objects`, don't remove `columns` property from `sheetOptions`
            // because it's still required later to apply the column `width`.
            options: sheetOptions
          };
        }),
        options: arg2 || {}
      };
    }
  }
  throw new Error("Invalid argument");
}
function isDataRows(array2) {
  return array2.length === 0 || Array.isArray(array2[0]);
}
function singleSheet(data, objects, sheetOptions, options) {
  return {
    sheets: [{
      data: objects ? mapObjectsToDataRows(objects, sheetOptions.columns) : data,
      // Don't remove `columns` property from `sheetOptions` because it's still
      // required later to apply the column `width`.
      options: sheetOptions || {}
    }],
    options: options || {}
  };
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/findElementsNonRecursive_.js
function findElementsNonRecursive_(xml) {
  var _ref = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {}, tagName = _ref.tagName, stopAfterFirstMatch = _ref.stopAfterFirstMatch;
  var openingTagRegExp = new RegExp(getOpeningTagRegExpPattern(tagName), stopAfterFirstMatch ? void 0 : "g");
  var results = [];
  var openingTagMatch;
  while ((openingTagMatch = openingTagRegExp.exec(xml)) !== null) {
    var openingTag = openingTagMatch[0];
    var openingTagName = tagName || openingTagMatch[1];
    var attributes = {};
    var attributeRegExp = new RegExp('\\s+([^\\s=>]+)(?:="([^\\s=>]+)")', "g");
    var attributeMatch = void 0;
    while ((attributeMatch = attributeRegExp.exec(openingTag)) !== null) {
      attributes[attributeMatch[1]] = attributeMatch[2];
    }
    var result = {
      tagName: openingTagName,
      // openingTagMarkup: openingTag,
      openingTagStartIndex: openingTagMatch.index,
      openingTagEndIndex: openingTagMatch.index + openingTag.length - 1,
      openingTagAttributes: attributes,
      selfClosingTag: false,
      // closingTagMarkup: undefined,
      closingTagStartIndex: void 0,
      closingTagEndIndex: void 0
    };
    if (openingTag[openingTag.length - 2] === "/") {
      result.selfClosingTag = true;
    } else {
      var closingTagPosition = findClosingTagPosition(xml, result.openingTagEndIndex + 1, openingTagName);
      if (!closingTagPosition) {
        throw new Error("Invalid XML: No closing tag: </".concat(openingTagName, ">"));
      }
      result.closingTagStartIndex = closingTagPosition[0];
      result.closingTagEndIndex = closingTagPosition[1];
    }
    results.push(result);
    if (stopAfterFirstMatch) {
      break;
    }
    if (result.selfClosingTag) {
      openingTagRegExp.lastIndex = result.openingTagEndIndex + 1;
    } else {
      openingTagRegExp.lastIndex = result.closingTagEndIndex + 1;
    }
  }
  return results;
}
function findClosingTagPosition(xml, startFromIndex, tagName) {
  var openingOrClosingTagRegExp = new RegExp("<(/)?" + tagName + "(?:\\s+[^>]+|/)?>", "g");
  openingOrClosingTagRegExp.lastIndex = startFromIndex;
  var nestingLevel = 0;
  var openingOrClosingTagMatch;
  while ((openingOrClosingTagMatch = openingOrClosingTagRegExp.exec(xml)) !== null) {
    var openingOrClosingTag = openingOrClosingTagMatch[0];
    var closingTagMarker = openingOrClosingTagMatch[1];
    if (closingTagMarker) {
      if (nestingLevel > 0) {
        nestingLevel--;
      } else {
        return [openingOrClosingTagMatch.index, openingOrClosingTagMatch.index + openingOrClosingTag.length - 1];
      }
    } else {
      nestingLevel++;
    }
  }
}
function getOpeningTagRegExpPattern(tagName) {
  return "<" + (tagName || "([^\\s/>]+)") + "(?:\\s+[^>]+|/)?>";
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/findElement.js
function findElement(xml, tagName) {
  var elements2 = findElementsNonRecursive_(xml, {
    tagName,
    stopAfterFirstMatch: true
  });
  return elements2[0];
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/setMarkupInsideElement.js
function setMarkupInsideElement(xml, element, replacementXml) {
  if (replacementXml) {
    if (element.selfClosingTag) {
      return xml.slice(0, element.openingTagEndIndex - "/".length) + ">" + replacementXml + "</" + element.tagName + ">" + xml.slice(element.openingTagEndIndex + 1);
    }
    return xml.slice(0, element.openingTagEndIndex + 1) + replacementXml + xml.slice(element.closingTagStartIndex);
  } else {
    if (element.selfClosingTag) {
      return xml;
    }
    return xml.slice(0, element.openingTagEndIndex) + "/>" + xml.slice(element.closingTagEndIndex + 1);
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/appendMarkupInsideElement.js
function appendMarkupInsideElement(xml, element, addedXml) {
  if (element.selfClosingTag) {
    return setMarkupInsideElement(xml, element, addedXml);
  }
  return xml.slice(0, element.closingTagStartIndex) + addedXml + xml.slice(element.closingTagStartIndex);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getMarkupInsideElement.js
function getMarkupInsideElement(xml, element) {
  if (element.selfClosingTag) {
    return "";
  }
  return xml.substring(element.openingTagEndIndex + 1, element.closingTagStartIndex);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/applyEnclosingElementOffset.js
function applyEnclosingElementOffset(element, enclosingElement) {
  var enclosingElementOffset = enclosingElement.openingTagEndIndex + 1;
  element.openingTagStartIndex += enclosingElementOffset;
  element.openingTagEndIndex += enclosingElementOffset;
  if (!element.selfClosingTag) {
    element.closingTagStartIndex += enclosingElementOffset;
    element.closingTagEndIndex += enclosingElementOffset;
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/getChildElements.js
function _createForOfIteratorHelperLoose8(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray11(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray11(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray11(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray11(r, a) : void 0;
  }
}
function _arrayLikeToArray11(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function getChildElements(xml, element) {
  var children = findElementsNonRecursive_(getMarkupInsideElement(xml, element));
  for (var _iterator2 = _createForOfIteratorHelperLoose8(children), _step2; !(_step2 = _iterator2()).done; ) {
    var child = _step2.value;
    applyEnclosingElementOffset(child, element);
  }
  return children;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/prependMarkupInsideElement.js
function prependMarkupInsideElement(xml, element, addedXml) {
  if (element.selfClosingTag) {
    return setMarkupInsideElement(xml, element, addedXml);
  }
  return xml.slice(0, element.openingTagEndIndex + 1) + addedXml + xml.slice(element.openingTagEndIndex + 1);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/orderOfSiblings.js
var orderOfSiblings_default = {
  // This is what Google AI returned for a search query: "xlsx workbook.xml elements order".
  // They say, this order is defined in `CT_Workbook` schema of ECMA-376 specification.
  "xl/workbook.xml": [["workbook", [
    "workbookPr",
    // (Workbook Properties)
    "bookViews",
    // (Book Views)
    "sheets",
    // (List of sheets)
    "pivotCaches",
    // (If applicable)
    "definedNames",
    // (Named ranges)
    "calcPr"
    // (Calculation properties)
  ]]],
  // This is what Google AI returned for a search query: "xlsx styles.xml elements order".
  // They say, this order is defined in `CT_Stylesheet` schema of ECMA-376 specification.
  "xl/styles.xml": [["styleSheet", [
    "numFmts",
    // Defines custom number formats.
    "fonts",
    // Contains font definitions (font name, size, color).
    "fills",
    // Defines cell background colors/patterns.
    "borders",
    // Defines cell borders.
    "cellStyleXfs",
    // Master cell styles (usually style 0 is "Normal").
    "cellXfs",
    // Actual cell formatting definitions (<xf>) referenced by cells.
    "cellStyles",
    // Connects named styles to cellStyleXfs.
    "dxfs",
    // Differential formats (conditional formatting).
    "tableStyles"
    // Table-specific styles.
  ]]],
  // This is what Google AI returned for a search query: "xlsx sheet.xml elements order".
  // They say, this order is defined in `CT_Worksheet` schema of ECMA-376 specification.
  "xl/worksheets/sheet{id}.xml": [["worksheet", [
    "sheetPr",
    // Sheet properties (e.g., tab color, filter configurations).
    "dimension",
    // Defines the range of used cells (e.g., ref="A1:C10").
    "sheetViews",
    // View settings like freeze panes, zoom level, and whether the sheet is selected.
    "sheetFormatPr",
    // Default row height and column width properties.
    "cols",
    // Defines column-specific properties (width, hidden status).
    "sheetData",
    // (Required) The main container for cell data, rows, and values.
    "sheetCalcPr",
    // Calculation properties.
    "sheetProtection",
    // Sheet-level security and locked status.
    "protectedRanges",
    // Specific ranges that are protected.
    "scenarios",
    // Worksheet scenarios.
    "autoFilter",
    // Filter range definitions.
    "sortState",
    // Current sort information.
    "dataConsolidate",
    // Data consolidation settings.
    "customSheetViews",
    // Custom view settings.
    "mergeCells",
    // Defines ranges of merged cells.
    "phoneticPr",
    // Phonetic information properties.
    "conditionalFormatting",
    // Rules for formatting based on cell values.
    "dataValidations",
    // Data entry rules and dropdowns.
    "hyperlinks",
    // Links to external sites or other sheet locations.
    "printOptions",
    // Defines specific printing preferences, such as centering, gridlines, and headings.
    "pageMargins",
    // Defines the white space between the worksheet data and the edges of the printed page.
    "pageSetup",
    // Printing and layout settings.
    "headerFooter",
    // Sheet header and footer content.
    "rowBreaks",
    // Manual page breaks.
    "colBreaks",
    // Manual page breaks.
    "drawing",
    // References to graphics or charts (points to drawing.xml).
    "legacyDrawing",
    // References to legacy objects like comments or form controls.
    "picture",
    // Background image properties.
    "oleObjects",
    // Embedded OLE objects.
    "controls",
    // Form or ActiveX controls.
    "tableParts",
    // Links to defined Excel tables within the sheet.
    "extLst"
    // Extension list for future-proofing and custom metadata.
  ]]]
};

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getOrderOfSiblings.js
function getOrderOfSiblings(fileName) {
  var orderOfSiblings = orderOfSiblings_default[fileName];
  if (!orderOfSiblings) {
    return;
  }
  for (var _len = arguments.length, parentTagNames = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
    parentTagNames[_key - 1] = arguments[_key];
  }
  if (parentTagNames.length === 0) {
    throw new Error("Parent element tag name(s) required");
  }
  var _loop = function _loop2() {
    var tagName = _parentTagNames[_i2];
    var orderOfSiblingsMatchingElement = orderOfSiblings.find(function(element) {
      if (Array.isArray(element)) {
        return element[0] === tagName;
      } else {
        return element === tagName;
      }
    });
    if (!orderOfSiblingsMatchingElement) {
      return {
        v: void 0
      };
    }
    if (Array.isArray(orderOfSiblingsMatchingElement)) {
      orderOfSiblings = orderOfSiblingsMatchingElement[1];
    } else {
      return {
        v: void 0
      };
    }
  }, _ret;
  for (var _i2 = 0, _parentTagNames = parentTagNames; _i2 < _parentTagNames.length; _i2++) {
    _ret = _loop();
    if (_ret) return _ret.v;
  }
  if (orderOfSiblings) {
    return orderOfSiblings.map(function(element) {
      if (Array.isArray(element)) {
        return element[0];
      } else {
        return element;
      }
    });
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/insertElementMarkupAccordingToOrderOfSiblings.js
function _createForOfIteratorHelperLoose9(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray12(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray12(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray12(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray12(r, a) : void 0;
  }
}
function _arrayLikeToArray12(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function insertElementMarkupAccordingToOrderOfSiblings(xml, elementMarkup, orderOfSiblings) {
  for (var _len = arguments.length, parentElementTagNames = new Array(_len > 3 ? _len - 3 : 0), _key = 3; _key < _len; _key++) {
    parentElementTagNames[_key - 3] = arguments[_key];
  }
  if (typeof orderOfSiblings === "string") {
    var fileName = elementMarkup;
    var topParentElementTagName = orderOfSiblings;
    elementMarkup = parentElementTagNames.pop();
    parentElementTagNames.unshift(topParentElementTagName);
    orderOfSiblings = getOrderOfSiblings.apply(void 0, [fileName].concat(parentElementTagNames));
  } else {
    parentElementTagNames.reverse();
  }
  if (parentElementTagNames.length === 0) {
    throw new Error("Parent element tag name(s) required");
  }
  var parentElement;
  var _loop = function _loop3() {
    var parentElementTagName = _parentElementTagName[_i2];
    if (parentElement) {
      parentElement = getChildElements(xml, parentElement).find(function(_) {
        return _.tagName === parentElementTagName;
      });
    } else {
      parentElement = findElement(xml, parentElementTagName);
    }
    if (!parentElement) {
      throw new Error("Element not found: <".concat(parentElementTagName, ">"));
    }
  };
  for (var _i2 = 0, _parentElementTagName = parentElementTagNames; _i2 < _parentElementTagName.length; _i2++) {
    _loop();
  }
  var elementTagNameMatch = elementMarkup.match(TAG_NAME_REG_EXP);
  if (!elementTagNameMatch) {
    throw new Error("No tag name found in: ".concat(elementMarkup));
  }
  var elementTagName = elementTagNameMatch[1];
  if (!orderOfSiblings || orderOfSiblings.length < 2) {
    return appendMarkupInsideElement(xml, parentElement, elementMarkup);
  }
  var children = getChildElements(xml, parentElement);
  if (children.length === 0) {
    return appendMarkupInsideElement(xml, parentElement, elementMarkup);
  }
  var elementTagNameOrder = orderOfSiblings.indexOf(elementTagName);
  if (elementTagNameOrder < 0) {
    return appendMarkupInsideElement(xml, parentElement, elementMarkup);
  }
  var tagNamesBeforeElement = orderOfSiblings.slice(0, elementTagNameOrder).reverse();
  var _loop2 = function _loop22() {
    var tagName = _step2.value;
    var precedingElement = children.find(function(_) {
      return _.tagName === tagName;
    });
    if (precedingElement) {
      return {
        v: xml.slice(0, precedingElement.selfClosingTag ? precedingElement.openingTagEndIndex + 1 : precedingElement.closingTagEndIndex + 1) + elementMarkup + xml.slice(precedingElement.selfClosingTag ? precedingElement.openingTagEndIndex + 1 : precedingElement.closingTagEndIndex + 1)
      };
    }
  }, _ret;
  for (var _iterator2 = _createForOfIteratorHelperLoose9(tagNamesBeforeElement), _step2; !(_step2 = _iterator2()).done; ) {
    _ret = _loop2();
    if (_ret) return _ret.v;
  }
  return prependMarkupInsideElement(xml, parentElement, elementMarkup);
}
var TAG_NAME_REG_EXP = new RegExp(getOpeningTagRegExpPattern());

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/features/conditionalFormatting.js
function _createForOfIteratorHelperLoose10(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray13(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray13(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray13(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray13(r, a) : void 0;
  }
}
function _arrayLikeToArray13(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
var conditionalFormatting_default = {
  files: {
    transform: {
      "xl/worksheets/sheet{id}.xml": {
        // For some weird reason, Excel 2007 demands `<conditionalFormatting/>` element to go before `<drawing/>` element.
        // Because `<drawing/>` element is added before any of the `insert()`s of any features,
        // this feature has to use a `transform()` function instead of an `insert()` function.
        transform: function transform2(xml, sheetOptions, _ref) {
          var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId;
          var conditionalFormatting = sheetOptions.conditionalFormatting;
          if (conditionalFormatting) {
            var conditionalFormattingRulesXml = getConditionalFormattingRulesXml(conditionalFormatting);
            return insertElementMarkupAccordingToOrderOfSiblings(xml, "xl/worksheets/sheet{id}.xml", "worksheet", conditionalFormattingRulesXml);
          }
          return xml;
        }
      },
      "xl/styles.xml": {
        insert: function insert(sheetsOptions) {
          var sheetsConditionalFormatting = sheetsOptions.map(function(sheetOptions) {
            return sheetOptions.conditionalFormatting;
          });
          if (sheetsConditionalFormatting.some(Boolean)) {
            return getConditionalFormattingStylesXml(sheetsConditionalFormatting);
          }
        }
      }
    }
  }
};
function getConditionalFormattingRulesXml(conditionalFormattingRules) {
  var xml = "";
  var i2 = 0;
  for (var _iterator2 = _createForOfIteratorHelperLoose10(conditionalFormattingRules), _step2; !(_step2 = _iterator2()).done; ) {
    var conditionalFormattingRule = _step2.value;
    var _conditionalFormattin = conditionalFormattingRule.cellRange, from = _conditionalFormattin.from, to = _conditionalFormattin.to, _conditionalFormattin2 = conditionalFormattingRule.condition, formula2 = _conditionalFormattin2.formula, operator = _conditionalFormattin2.operator, value = _conditionalFormattin2.value, value2 = _conditionalFormattin2.value2;
    var cellRange = getCellAddress(from.row - 1, from.column - 1) + ":" + getCellAddress(to.row - 1, to.column - 1);
    xml += '<conditionalFormatting sqref="'.concat(cellRange, '">');
    var priority = i2 + 1;
    var dxfId = conditionalFormattingRule._globalIndex;
    if (formula2) {
      xml += '<cfRule type="expression" dxfId="'.concat(dxfId, '" priority="').concat(priority, '">');
      xml += "<formula>".concat(sanitizeTextContent(formula2), "</formula>");
      xml += "</cfRule>";
    } else if (operator) {
      xml += '<cfRule type="cellIs" operator="'.concat(getXlsxOperatorName(operator), '" dxfId="').concat(dxfId, '" priority="').concat(priority, '">');
      xml += "<formula>".concat(sanitizeTextContent(formatValue(value)), "</formula>");
      if (getXlsxOperatorName(operator) === "between") {
        xml += "<formula>".concat(sanitizeTextContent(formatValue(value2)), "</formula>");
      }
      xml += "</cfRule>";
    } else {
      throw new Error("Invalid conditional formatting rule:\n".concat(JSON.stringify(conditionalFormattingRule, null, 2)));
    }
    xml += "</conditionalFormatting>";
    i2++;
  }
  return xml;
}
function formatValue(value) {
  if (typeof value === "string") {
    return '"' + value + '"';
  }
  return String(value);
}
function getXlsxOperatorName(operator) {
  switch (operator) {
    case "<":
      return "lessThan";
    case ">":
      return "greaterThan";
    case "<=":
      return "lessThanOrEqual";
    case ">=":
      return "greaterThanOrEqual";
    case "=":
      return "equal";
    case "!=":
      return "notEqual";
    case "...":
      return "between";
    default:
      throw new Error("Unknown conditional formatting operator: ".concat(operator));
  }
}
function getConditionalFormattingStylesXml(sheetsConditionalFormatting) {
  var totalConditionalFormattingRulesCount = 0;
  for (var _iterator2 = _createForOfIteratorHelperLoose10(sheetsConditionalFormatting), _step2; !(_step2 = _iterator2()).done; ) {
    var conditionalFormattingOfSheet = _step2.value;
    if (conditionalFormattingOfSheet) {
      totalConditionalFormattingRulesCount += conditionalFormattingOfSheet.length;
    }
  }
  var xml = "";
  xml += '<dxfs count="'.concat(totalConditionalFormattingRulesCount, '">');
  for (var _iterator3 = _createForOfIteratorHelperLoose10(sheetsConditionalFormatting), _step3; !(_step3 = _iterator3()).done; ) {
    var _conditionalFormattingOfSheet = _step3.value;
    if (_conditionalFormattingOfSheet) {
      for (var _iterator4 = _createForOfIteratorHelperLoose10(_conditionalFormattingOfSheet), _step4; !(_step4 = _iterator4()).done; ) {
        var conditionalFormattingRule = _step4.value;
        var _conditionalFormattin3 = conditionalFormattingRule.style, fontFamily = _conditionalFormattin3.fontFamily, fontSize = _conditionalFormattin3.fontSize, fontWeight = _conditionalFormattin3.fontWeight, fontStyle = _conditionalFormattin3.fontStyle, textDecoration = _conditionalFormattin3.textDecoration, textColor = _conditionalFormattin3.textColor, backgroundColor = _conditionalFormattin3.backgroundColor, fillPatternStyle = _conditionalFormattin3.fillPatternStyle, fillPatternColor = _conditionalFormattin3.fillPatternColor, borderColor = _conditionalFormattin3.borderColor, borderStyle = _conditionalFormattin3.borderStyle, leftBorderColor = _conditionalFormattin3.leftBorderColor, leftBorderStyle = _conditionalFormattin3.leftBorderStyle, rightBorderColor = _conditionalFormattin3.rightBorderColor, rightBorderStyle = _conditionalFormattin3.rightBorderStyle, topBorderColor = _conditionalFormattin3.topBorderColor, topBorderStyle = _conditionalFormattin3.topBorderStyle, bottomBorderColor = _conditionalFormattin3.bottomBorderColor, bottomBorderStyle = _conditionalFormattin3.bottomBorderStyle;
        xml += "<dxf>";
        var font = {
          fontFamily,
          fontSize,
          fontWeight,
          fontStyle,
          textDecoration,
          textColor
        };
        if (hasFont(font)) {
          if (fontFamily) {
            throw new Error("Conditional formatting: `fontFamily` not allowed");
          }
          if (typeof fontSize === "number") {
            throw new Error("Conditional formatting: `fontSize` not allowed");
          }
          xml += getFontXml(font);
        }
        var fill = {
          backgroundColor,
          fillPatternStyle,
          fillPatternColor
        };
        if (hasFill(fill)) {
          xml += getFillXml(fill, {
            conditionalFormatting: true
          });
        }
        var border2 = {
          borderColor,
          borderStyle,
          leftBorderColor,
          leftBorderStyle,
          rightBorderColor,
          rightBorderStyle,
          topBorderColor,
          topBorderStyle,
          bottomBorderColor,
          bottomBorderStyle
        };
        if (hasBorder(border2)) {
          xml += getBorderXml(border2);
        }
        xml += "</dxf>";
      }
    }
  }
  xml += "</dxfs>";
  return xml;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/getFileExtensionForContentType.js
function getFileExtensionForContentType(contentType) {
  if (!contentType) {
    throw new Error("`contentType` required");
  }
  var extension = contentType.toLowerCase().replace(/.*\//, "");
  if (!extension) {
    throw new Error("Unsupported `contentType`: " + contentType);
  }
  return extension;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/features/images.js
function _typeof3(o) {
  "@babel/helpers - typeof";
  return _typeof3 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof3(o);
}
function _createForOfIteratorHelperLoose11(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray14(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _toConsumableArray(r) {
  return _arrayWithoutHoles(r) || _iterableToArray(r) || _unsupportedIterableToArray14(r) || _nonIterableSpread();
}
function _nonIterableSpread() {
  throw new TypeError("Invalid attempt to spread non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray14(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray14(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray14(r, a) : void 0;
  }
}
function _iterableToArray(r) {
  if ("undefined" != typeof Symbol && null != r[Symbol.iterator] || null != r["@@iterator"]) return Array.from(r);
}
function _arrayWithoutHoles(r) {
  if (Array.isArray(r)) return _arrayLikeToArray14(r);
}
function _arrayLikeToArray14(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function ownKeys3(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread3(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys3(Object(t), true).forEach(function(r2) {
      _defineProperty3(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys3(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _defineProperty3(e, r, t) {
  return (r = _toPropertyKey3(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e;
}
function _toPropertyKey3(t) {
  var i2 = _toPrimitive3(t, "string");
  return "symbol" == _typeof3(i2) ? i2 : i2 + "";
}
function _toPrimitive3(t, r) {
  if ("object" != _typeof3(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i2 = e.call(t, r || "default");
    if ("object" != _typeof3(i2)) return i2;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
var images_default = {
  files: {
    transform: {
      "[Content_Types].xml": {
        insert: function insert2(sheetsOptions) {
          var sheetsImages = sheetsOptions.map(function(sheetOptions) {
            return sheetOptions.images;
          });
          if (sheetsImages.some(Boolean)) {
            return getContentTypesXml(sheetsImages);
          }
        }
      },
      "xl/drawings/drawing{id}.xml": {
        insert: function insert3(sheetOptions, _ref) {
          var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId;
          var images = sheetOptions.images;
          if (images) {
            return getImagesDrawingXml({
              images
            });
          }
        }
      },
      "xl/drawings/_rels/drawing{id}.xml.rels": {
        insert: function insert4(sheetOptions, _ref2) {
          var sheetIndex = _ref2.sheetIndex, sheetId = _ref2.sheetId;
          var images = sheetOptions.images;
          if (images) {
            return getImagesDrawingXmlRels({
              images,
              sheetIndex
            });
          }
        }
      }
    },
    write: {
      files: function files(sheetsOptions, _ref3) {
        var read = _ref3.read;
        var sheetsImages = sheetsOptions.map(function(sheetOptions) {
          return sheetOptions.images;
        });
        if (sheetsImages.some(Boolean)) {
          return sheetsImages.map(function(images, sheetIndex) {
            if (images) {
              return images.reduce(function(imagesContent, image, imageIndex) {
                return _objectSpread3(_objectSpread3({}, imagesContent), {}, _defineProperty3({}, "xl/media/".concat(getImageFileName(image, {
                  sheetIndex,
                  imageIndex
                })), image.content));
              }, {});
            }
            return {};
          }).reduce(function(allImagesContent, sheetImagesContent) {
            return _objectSpread3(_objectSpread3({}, allImagesContent), sheetImagesContent);
          }, {});
        }
      }
    }
  }
};
function getContentTypesXml(sheetsImages) {
  var imagesFromAllSheets = sheetsImages.reduce(function(all, images) {
    return [].concat(_toConsumableArray(all), _toConsumableArray(images || []));
  }, []);
  var xml = "";
  for (var _iterator2 = _createForOfIteratorHelperLoose11(getFileExtensionContentTypes(imagesFromAllSheets)), _step2; !(_step2 = _iterator2()).done; ) {
    var _step$value = _step2.value, fileExtension = _step$value.fileExtension, contentType = _step$value.contentType;
    xml += '<Default Extension="'.concat(fileExtension, '" ContentType="').concat(contentType, '"/>');
  }
  return xml;
}
function getFileExtensionContentTypes(images) {
  var fileExtensionContentTypes = [];
  var addFileExtensionContentType = function addFileExtensionContentType2(image2) {
    var fileExtension = getFileExtensionForContentType(image2.contentType);
    var existingFileExtensionContentType = fileExtensionContentTypes.find(function(_) {
      return _.fileExtension === fileExtension;
    });
    if (!existingFileExtensionContentType) {
      fileExtensionContentTypes.push({
        fileExtension,
        contentType: image2.contentType
      });
    }
  };
  for (var _iterator2 = _createForOfIteratorHelperLoose11(images), _step2; !(_step2 = _iterator2()).done; ) {
    var image = _step2.value;
    addFileExtensionContentType(image);
  }
  return fileExtensionContentTypes;
}
function getImageFileName(image, _ref4) {
  var sheetIndex = _ref4.sheetIndex, imageIndex = _ref4.imageIndex;
  var sheetNumber = sheetIndex + 1;
  var imageNumber = imageIndex + 1;
  return "sheet".concat(sheetNumber, "-image").concat(imageNumber, ".").concat(getFileExtensionForContentType(image.contentType));
}
function getImagesDrawingXml(_ref5) {
  var images = _ref5.images;
  var xml = "";
  var i2 = 0;
  var _loop = function _loop2() {
    var image = _step3.value;
    var imageId = i2 + 1;
    var pxToEmu = function pxToEmu2(px) {
      return pxToEmu_(px, image.dpi);
    };
    xml += "<xdr:oneCellAnchor>";
    xml += "<xdr:from>";
    xml += "<xdr:col>".concat(image.anchor.column - 1, "</xdr:col>");
    xml += "<xdr:colOff>".concat(typeof image.offsetX === "number" ? pxToEmu(image.offsetX) : 0, "</xdr:colOff>");
    xml += "<xdr:row>".concat(image.anchor.row - 1, "</xdr:row>");
    xml += "<xdr:rowOff>".concat(typeof image.offsetY === "number" ? pxToEmu(image.offsetY) : 0, "</xdr:rowOff>");
    xml += "</xdr:from>";
    xml += '<xdr:ext cx="'.concat(pxToEmu(image.width), '" cy="').concat(pxToEmu(image.height), '"/>');
    xml += "<xdr:pic>";
    xml += "<xdr:nvPicPr>";
    xml += '<xdr:cNvPr id="'.concat(imageId, '" name="').concat(image.title ? sanitizeAttributeValue(image.title) : "Picture " + imageId, '" descr="').concat(image.description ? sanitizeAttributeValue(image.description) : "", '"/>');
    xml += "<xdr:cNvPicPr>";
    xml += '<a:picLocks noChangeAspect="1"/>';
    xml += "</xdr:cNvPicPr>";
    xml += "</xdr:nvPicPr>";
    xml += "<xdr:blipFill>";
    xml += '<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId-image-'.concat(imageId, '" cstate="print"/>');
    xml += "<a:stretch>";
    xml += "<a:fillRect/>";
    xml += "</a:stretch>";
    xml += "</xdr:blipFill>";
    xml += "<xdr:spPr>";
    xml += '<a:prstGeom prst="rect">';
    xml += "<a:avLst/>";
    xml += "</a:prstGeom>";
    xml += "</xdr:spPr>";
    xml += "</xdr:pic>";
    xml += "<xdr:clientData/>";
    xml += "</xdr:oneCellAnchor>";
    i2++;
  };
  for (var _iterator3 = _createForOfIteratorHelperLoose11(images), _step3; !(_step3 = _iterator3()).done; ) {
    _loop();
  }
  return xml;
}
function getImagesDrawingXmlRels(_ref6) {
  var images = _ref6.images, sheetIndex = _ref6.sheetIndex;
  return images.map(function(image, i2) {
    var imageId = i2 + 1;
    return '<Relationship Id="rId-image-'.concat(imageId, '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/').concat(getImageFileName(image, {
      sheetIndex,
      imageIndex: i2
    }), '"/>');
  }).join("");
}
var DEFAULT_DISPLAY_DPI = 96;
var DEFAULT_IMAGE_DPI = 96;
function pxToEmu_(px, imageDpi) {
  var displayDpi = DEFAULT_DISPLAY_DPI;
  return Math.round(px * 9525 * (DEFAULT_DISPLAY_DPI / displayDpi) * (DEFAULT_IMAGE_DPI / imageDpi));
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/replaceElement.js
function replaceElement(xml, element, replacementXml) {
  if (element.selfClosingTag) {
    return xml.slice(0, element.openingTagStartIndex) + replacementXml + xml.slice(element.openingTagEndIndex + 1);
  }
  return xml.slice(0, element.openingTagStartIndex) + replacementXml + xml.slice(element.closingTagEndIndex + 1);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xml/findElementInsideElement.js
function findElementInsideElement(xml, tagName, enclosingElement) {
  var element = findElement(getMarkupInsideElement(xml, enclosingElement), tagName);
  if (element) {
    applyEnclosingElementOffset(element, enclosingElement);
    return element;
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/features/stickyRowsOrColumns.js
var stickyRowsOrColumns_default = {
  files: {
    transform: {
      "xl/worksheets/sheet{id}.xml": {
        transform: function transform3(xml, sheetOptions, _ref) {
          var sheetIndex = _ref.sheetIndex, sheetId = _ref.sheetId;
          if (hasStickyRowsOrColumns(sheetOptions)) {
            var stickyRowsCount = sheetOptions.stickyRowsCount, stickyColumnsCount = sheetOptions.stickyColumnsCount;
            var paneAttributes = {
              // The vertical position of the split, in 1/20th of a point (twips),
              // or, when frozen, the number of visible rows in the top pane(s).
              ySplit: stickyRowsCount || 0,
              // The horizontal position of the split, in 1/20th of a point (twips),
              // or, when frozen, the number of visible columns in the left pane(s).
              xSplit: stickyColumnsCount || 0,
              // The visible cell in the top-left corner of the bottom-right pane.
              topLeftCell: getCellAddress(stickyRowsCount || 0, stickyColumnsCount || 0),
              // `activePane` defines which pane is active in a "split" or "frozen" `state`.
              // Possible values: "bottomLeft", "bottomRight", "topLeft", "topRight".
              activePane: "bottomRight",
              // `state: "frozen"` indicates that the panes are frozen, meaning the split area
              // (usually top rows or leftmost columns) remains fixed while the rest of the sheet scrolls.
              // Other possible values:
              // "split" — Indicates that the window is split into separate panes that can be scrolled independently, but are not locked in place.
              // "frozenSplit" — A combination used in specific scenarios (often by Excel itself) to manage complex freezing.
              state: "frozen"
            };
            var sheetViewElement = findElement(xml, "sheetView");
            if (sheetViewElement) {
              var paneElement = findElementInsideElement(xml, "pane", sheetViewElement);
              var paneXml = getSelfClosingTagMarkup("pane", paneAttributes);
              if (paneElement) {
                xml = replaceElement(xml, paneElement, paneXml);
              } else {
                xml = appendMarkupInsideElement(xml, sheetViewElement, paneXml);
              }
            } else {
              var sheetViewsElement = findElement(xml, "sheetViews");
              if (sheetViewsElement) {
                throw new Error("xl/worksheets/sheet".concat(sheetId, ".xml: <sheetView/> not found"));
              }
              var sheetViewAttributes = {
                tabSelected: sheetIndex === 0 ? 1 : 0,
                // The first sheet is selected by default.
                workbookViewId: 0
              };
              var sheetViewsXml = getOpeningTagMarkup("sheetViews") + getOpeningTagMarkup("sheetView", sheetViewAttributes) + getSelfClosingTagMarkup("pane", paneAttributes) + getClosingTagMarkup("sheetView", sheetViewAttributes) + getClosingTagMarkup("sheetViews");
              var worksheetElement = findElement(xml, "worksheet");
              xml = insertElementMarkupAccordingToOrderOfSiblings(xml, "xl/worksheets/sheet{id}.xml", "worksheet", sheetViewsXml);
            }
          }
          return xml;
        }
      },
      "xl/workbook.xml": {
        transform: function transform4(xml, sheetsOptions) {
          if (sheetsOptions.some(hasStickyRowsOrColumns)) {
            var workbookViewElement = findElement(xml, "workbookView");
            if (!workbookViewElement) {
              var bookViewsElement = findElement(xml, "bookViews");
              if (bookViewsElement) {
                throw new Error("xl/workbook.xml: <workbookView/> not found");
              }
              return insertElementMarkupAccordingToOrderOfSiblings(xml, "xl/workbook.xml", "workbook", "<bookViews><workbookView/></bookViews>");
            }
          }
          return xml;
        }
      }
    }
  }
};
function hasStickyRowsOrColumns(sheetOptions) {
  return Boolean(sheetOptions.stickyRowsCount) || Boolean(sheetOptions.stickyColumnsCount);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/getFeatures.js
function getFeatures(customFeatures, sheetsData) {
  var features = [];
  features.push(conditionalFormatting_default);
  features.push(images_default);
  features.push(stickyRowsOrColumns_default);
  if (customFeatures) {
    customFeatures.forEach(validateFeature);
    features = features.concat(customFeatures);
  }
  return features;
}
var TRANSFORMABLE_FILES = ["[Content_Types].xml", "_rels/.rels", "xl/styles.xml", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet{id}.xml", "xl/worksheets/_rels/sheet{id}.xml.rels", "xl/drawings/drawing{id}.xml", "xl/drawings/_rels/drawing{id}.xml.rels"];
function validateFeature(feature) {
  if (feature.files && feature.files.transform) {
    for (var _i2 = 0, _Object$keys = Object.keys(feature.files.transform); _i2 < _Object$keys.length; _i2++) {
      var key = _Object$keys[_i2];
      if (TRANSFORMABLE_FILES.indexOf(key) < 0) {
        throw new Error("Unknown file to transform: ".concat(key));
      }
    }
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/initializeSharedStrings.js
function initializeSharedStrings() {
  var sharedStrings = [];
  var sharedStringIdByString = /* @__PURE__ */ Object.create(null);
  return {
    getSharedStrings: function getSharedStrings() {
      return sharedStrings;
    },
    findOrCreateSharedString: function findOrCreateSharedString(string3) {
      var id = sharedStringIdByString[string3];
      if (id === void 0) {
        id = sharedStrings.length;
        sharedStringIdByString[string3] = id;
        sharedStrings.push(string3);
      }
      return id;
    }
  };
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/validateSheetNames.js
function _createForOfIteratorHelperLoose12(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray15(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray15(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray15(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray15(r, a) : void 0;
  }
}
function _arrayLikeToArray15(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function validateSheetNames(sheetNames) {
  for (var _iterator2 = _createForOfIteratorHelperLoose12(sheetNames), _step2; !(_step2 = _iterator2()).done; ) {
    var sheetName = _step2.value;
    validateSheetName(sheetName);
  }
  validateSheetNamesUniqueness(sheetNames);
}
var ILLEGAL_CHARACTERS_IN_SHEET_NAME = /[\[\]\/\\:*?]+/;
function validateSheetName(sheetName) {
  if (!sheetName) {
    throw new Error('Sheet name is ""');
  }
  if (sheetName.length > 31) {
    throw new Error('Sheet name too long (> 31): "'.concat(sheetName, '"'));
  }
  if (ILLEGAL_CHARACTERS_IN_SHEET_NAME.test(sheetName)) {
    throw new Error('Sheet name has illegal chars: "'.concat(sheetName, '"'));
  }
  if (sheetName[0] === "'" || sheetName[sheetName.length - 1] === "'") {
    throw new Error('Sheet name starts or ends with an apostrophe: "'.concat(sheetName, '"'));
  }
}
function validateSheetNamesUniqueness(sheetNames) {
  var lowerCaseSheetNames = sheetNames.map(function(_) {
    return _.toLowerCase();
  });
  var i2 = 0;
  while (i2 < sheetNames.length) {
    if (lowerCaseSheetNames.indexOf(sheetNames[i2].toLowerCase()) !== i2) {
      throw new Error('Duplicate sheet name: "'.concat(sheetNames[i2], '"'));
    }
    i2++;
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/initializeSheets.js
function initializeSheets(sheetsData, sheetsOptions, globalOptions) {
  var _initializeSharedStri = initializeSharedStrings(), getSharedStrings = _initializeSharedStri.getSharedStrings, findOrCreateSharedString = _initializeSharedStri.findOrCreateSharedString;
  var defaultFont = getDefaultFont(globalOptions);
  var _initializeStyles = initializeStyles(defaultFont), getCellStyles = _initializeStyles.getCellStyles, findOrCreateCellStyle = _initializeStyles.findOrCreateCellStyle;
  var sheetNames = sheetsOptions.map(function(sheetOptions) {
    return sheetOptions.sheet;
  });
  validateSheetNames(sheetNames);
  var sheetXmlParameters = [];
  var sheetIndex = 0;
  while (sheetIndex < sheetNames.length) {
    sheetXmlParameters.push({
      sheetData: sheetsData[sheetIndex],
      sheetOptions: sheetsOptions[sheetIndex],
      sheetIndex,
      sheetId: getSheetId(sheetIndex),
      hasDefaultFont: Boolean(defaultFont),
      // hasDefaultFont: Boolean(sheetsDefaultFonts[sheetIndex]),
      // findOrCreateCellStyle: (style) => findOrCreateCellStyle(style, sheetIndex),
      findOrCreateCellStyle,
      findOrCreateSharedString
    });
    sheetIndex++;
  }
  return {
    sheets: sheetNames.map(function(sheetName, _i2) {
      var sheetIndex2 = _i2;
      return {
        sheetId: getSheetId(sheetIndex2),
        sheetName,
        sheetXmlParameters: sheetXmlParameters[sheetIndex2]
      };
    }),
    getSharedStrings,
    getCellStyles
  };
}
function getSheetId(sheetIndex) {
  return String(sheetIndex + 1);
}
function getDefaultFont(globalOptions) {
  var fontFamily = globalOptions.fontFamily, fontSize = globalOptions.fontSize;
  if (fontFamily || typeof fontSize === "number") {
    return {
      fontFamily,
      fontSize
    };
  }
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/helpers/features/getWrittenFiles.js
function _typeof4(o) {
  "@babel/helpers - typeof";
  return _typeof4 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof4(o);
}
function ownKeys4(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread4(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys4(Object(t), true).forEach(function(r2) {
      _defineProperty4(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys4(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _defineProperty4(e, r, t) {
  return (r = _toPropertyKey4(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e;
}
function _toPropertyKey4(t) {
  var i2 = _toPrimitive4(t, "string");
  return "symbol" == _typeof4(i2) ? i2 : i2 + "";
}
function _toPrimitive4(t, r) {
  if ("object" != _typeof4(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i2 = e.call(t, r || "default");
    if ("object" != _typeof4(i2)) return i2;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
function _createForOfIteratorHelperLoose13(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray16(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray16(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray16(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray16(r, a) : void 0;
  }
}
function _arrayLikeToArray16(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function getWrittenFiles(features, sheetsOptions, _ref) {
  var read = _ref.read;
  var writtenFiles = {};
  for (var _iterator2 = _createForOfIteratorHelperLoose13(features), _step2; !(_step2 = _iterator2()).done; ) {
    var feature = _step2.value;
    if (feature.files && feature.files.write) {
      if (feature.files.write.files) {
        var files2 = feature.files.write.files(sheetsOptions, {
          read
        });
        if (files2) {
          writtenFiles = _objectSpread4(_objectSpread4({}, writtenFiles), files2);
        }
      }
    }
  }
  return writtenFiles;
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/xlsx/generateXlsxFileContents.js
function _typeof5(o) {
  "@babel/helpers - typeof";
  return _typeof5 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof5(o);
}
function ownKeys5(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread5(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys5(Object(t), true).forEach(function(r2) {
      _defineProperty5(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys5(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _defineProperty5(e, r, t) {
  return (r = _toPropertyKey5(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e;
}
function _toPropertyKey5(t) {
  var i2 = _toPrimitive5(t, "string");
  return "symbol" == _typeof5(i2) ? i2 : i2 + "";
}
function _toPrimitive5(t, r) {
  if ("object" != _typeof5(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i2 = e.call(t, r || "default");
    if ("object" != _typeof5(i2)) return i2;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
function _createForOfIteratorHelperLoose14(r, e) {
  var t = "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (t) return (t = t.call(r)).next.bind(t);
  if (Array.isArray(r) || (t = _unsupportedIterableToArray17(r)) || e && r && "number" == typeof r.length) {
    t && (r = t);
    var o = 0;
    return function() {
      return o >= r.length ? { done: true } : { done: false, value: r[o++] };
    };
  }
  throw new TypeError("Invalid attempt to iterate non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function _unsupportedIterableToArray17(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray17(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray17(r, a) : void 0;
  }
}
function _arrayLikeToArray17(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function generateXlsxFileContents(arg1, arg2, arg3) {
  var _getArguments = getArguments(arg1, arg2, arg3), sheetsDataAndOptions = _getArguments.sheets, options = _getArguments.options;
  var sheetsData = sheetsDataAndOptions.map(function(sheet) {
    return sheet.data;
  });
  var sheetsOptions = sheetsDataAndOptions.map(function(sheet) {
    return sheet.options;
  });
  sheetsOptions = setSheetNames(sheetsOptions);
  sheetsOptions = setConditionalFormattingRulesGlobalIndexes(sheetsOptions);
  var features = getFeatures(options.features);
  var files2 = {};
  var readFile = function readFile2(path2) {
    return files2[path2];
  };
  var writeFiles = function writeFiles2(filesToWrite) {
    for (var _i2 = 0, _Object$keys = Object.keys(filesToWrite); _i2 < _Object$keys.length; _i2++) {
      var path2 = _Object$keys[_i2];
      validateFilePath(path2);
      validateFileContent(path2, filesToWrite[path2]);
      files2[path2] = filesToWrite[path2];
    }
  };
  var _initializeSheets = initializeSheets(sheetsData, sheetsOptions, options), sheets = _initializeSheets.sheets, getSharedStrings = _initializeSheets.getSharedStrings, getCellStyles = _initializeSheets.getCellStyles;
  files2["[Content_Types].xml"] = generateContentTypesXml({
    sheetIds: sheets.map(function(_) {
      return _.sheetId;
    }),
    features,
    sheetsOptions
  });
  files2["_rels/.rels"] = generateRelsXml({
    features,
    sheetsOptions
  });
  files2["xl/_rels/workbook.xml.rels"] = generateWorkbookXmlRels({
    sheetIds: sheets.map(function(_) {
      return _.sheetId;
    }),
    features,
    sheetsOptions
  });
  files2["xl/workbook.xml"] = generateWorkbookXml({
    sheetIdsAndNames: sheets.map(function(_ref) {
      var sheetId2 = _ref.sheetId, sheetName = _ref.sheetName;
      return {
        sheetId: sheetId2,
        sheetName
      };
    }),
    features,
    sheetsOptions
  });
  var sheetIndex = 0;
  for (var _iterator2 = _createForOfIteratorHelperLoose14(sheets), _step2; !(_step2 = _iterator2()).done; ) {
    var _step$value = _step2.value, sheetId = _step$value.sheetId, sheetXmlParameters = _step$value.sheetXmlParameters;
    var sheetOptions = sheetsOptions[sheetIndex];
    var sheetXml = generateSheetXml(sheetXmlParameters, {
      streaming: false
    }, features);
    files2["xl/worksheets/sheet".concat(sheetId, ".xml")] = sheetXml;
    files2["xl/worksheets/_rels/sheet".concat(sheetId, ".xml.rels")] = generateSheetXmlRels({
      sheetIndex,
      sheetId,
      sheetOptions,
      features
    });
    files2["xl/drawings/drawing".concat(sheetId, ".xml")] = generateDrawingXml({
      sheetIndex,
      sheetId,
      sheetOptions,
      features
    });
    files2["xl/drawings/_rels/drawing".concat(sheetId, ".xml.rels")] = generateDrawingXmlRels({
      sheetIndex,
      sheetId,
      sheetOptions,
      features
    });
    sheetIndex++;
  }
  writeFiles(getWrittenFiles(features, sheetsOptions, {
    read: readFile
  }));
  files2["xl/styles.xml"] = generateStylesXml(getCellStyles(), sheetsOptions, features);
  files2["xl/sharedStrings.xml"] = generateSharedStringsXml(getSharedStrings());
  removeUnusedDrawings(files2, sheets);
  return files2;
}
function removeUnusedDrawings(files2, sheets) {
  for (var _iterator2 = _createForOfIteratorHelperLoose14(sheets), _step2; !(_step2 = _iterator2()).done; ) {
    var sheetId = _step2.value.sheetId;
    if (files2["xl/drawings/drawing".concat(sheetId, ".xml")] === DRAWING_XML_START + DRAWING_XML_END) {
      delete files2["xl/drawings/drawing".concat(sheetId, ".xml")];
      delete files2["xl/drawings/_rels/drawing".concat(sheetId, ".xml.rels")];
      if (!removeSubstring(files2, "xl/worksheets/sheet".concat(sheetId, ".xml"), generateDrawingReference(getSelfClosingTagMarkup))) {
        throw new Error(COULD_NOT_REMOVE_UNUSED_DRAWINGS);
      }
      removeSubstring(files2, "xl/worksheets/_rels/sheet".concat(sheetId, ".xml.rels"), getDrawingRelationshipXml(sheetId));
      removeSubstring(files2, "[Content_Types].xml", getDrawingContentTypeXml(sheetId));
    }
  }
}
var COULD_NOT_REMOVE_UNUSED_DRAWINGS = "Couldn't remove unused drawings";
function removeSubstring(files2, key, substring) {
  if (!files2[key]) {
    throw new Error("File not found: ".concat(key));
  }
  if (files2[key].indexOf(substring) < 0) {
    throw new Error('Substring "'.concat(substring, '" not found in "').concat(key, '"'));
  }
  var stringBeforeRemoval = files2[key];
  var stringAfterRemoval = stringBeforeRemoval.replace(substring, "");
  files2[key] = stringAfterRemoval;
  return stringBeforeRemoval !== stringAfterRemoval;
}
function validateFilePath(path2) {
  if (path2[0] === "/") {
    throw new Error("File path must not start with a slash (/)");
  }
}
function validateFileContent(path2, content) {
  if (!content) {
    throw new Error("File `content` not specified: ".concat(path2));
  }
}
function setSheetNames(sheetsOptions) {
  return sheetsOptions.map(function(sheetOptions, sheetIndex) {
    return _objectSpread5(_objectSpread5({}, sheetOptions), {}, {
      sheet: sheetOptions.sheet || "Sheet".concat(sheetIndex + 1)
    });
  });
}
function setConditionalFormattingRulesGlobalIndexes(sheetsOptions) {
  var globalIndex = 0;
  return sheetsOptions.map(function(sheetOptions) {
    return _objectSpread5(_objectSpread5({}, sheetOptions), {}, {
      conditionalFormatting: sheetOptions.conditionalFormatting && sheetOptions.conditionalFormatting.map(function(conditionalFormattingRule) {
        return _objectSpread5(_objectSpread5({}, conditionalFormattingRule), {}, {
          // `++` operator returns the value before the increment.
          _globalIndex: globalIndex++
        });
      })
    });
  });
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/writeXlsxFileUniversal.js
function writeXlsxFile_(isSingleThread, arg1, arg2, arg3) {
  var dontUseWorkers = arg2 && arg2.worker === false || arg3 && arg3.worker === false;
  var createArrayBuffer = function createArrayBuffer2() {
    return (isSingleThread ? generateXlsxFileSync : dontUseWorkers ? generateXlsxFileSync : generateXlsxFileAsync)(arg1, arg2, arg3, convertFileContentToUint8Array);
  };
  return {
    toArrayBuffer: createArrayBuffer,
    toBlob: function toBlob() {
      return createArrayBuffer().then(convertArrayBufferToXlsxBlob);
    }
  };
}
function generateXlsxFile(arg1, arg2, arg3, convertFileContentToUint8Array2, createZipArchiveAsArrayBuffer) {
  return convertFilesContentToUint8Arrays(
    // Generate the files inside the `.xlsx` file.
    generateXlsxFileContents(arg1, arg2, arg3),
    convertFileContentToUint8Array2
  ).then(
    // Create a `.zip` archive with the files.
    // An `.xlsx` file is just a `.zip` archive with an `.xlsx` file extension.
    createZipArchiveAsArrayBuffer
  );
}
function generateXlsxFileSync(arg1, arg2, arg3, convertFileContentToUint8Array2) {
  return generateXlsxFile(arg1, arg2, arg3, convertFileContentToUint8Array2, zipToArrayBufferSync);
}
function generateXlsxFileAsync(arg1, arg2, arg3, convertFileContentToUint8Array2) {
  return generateXlsxFile(arg1, arg2, arg3, convertFileContentToUint8Array2, zipToArrayBuffer);
}

// ../../../../node_modules/.pnpm/write-excel-file@4.1.8_bare-buffer@3.7.4/node_modules/write-excel-file/modules/export/writeXlsxFileUniversalSingleThread.js
function writeXlsxFile(arg1, arg2, arg3) {
  return writeXlsxFile_(true, arg1, arg2, arg3);
}

// src/infrastructure/adapters/workbooks/xlsx-xml.ts
function escapeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}
function escapeSpreadsheetText(value) {
  return value.replaceAll(/_(?=x[0-9a-fA-F]{4}_)/gu, "_x005F_").replaceAll("\r", "_x000D_");
}
function excelFormula(expression) {
  return expression.replace(/^=/u, "").replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/gu, (token, offset, formula2) => {
    if (formula2[offset + token.length] !== "!") {
      return token;
    }
    const identifier = /^'([\p{L}_][\p{L}\p{N}_]*)'$/u.exec(token);
    return identifier?.[1] ?? token;
  });
}
function cellAddress(row, column, absolute = false) {
  let letters = "";
  for (let remaining = column + 1; remaining > 0; remaining = Math.floor((remaining - 1) / 26)) {
    letters = String.fromCharCode(65 + (remaining - 1) % 26) + letters;
  }
  return absolute ? "$" + letters + "$" + String(row + 1) : letters + String(row + 1);
}
function worksheetReference(sheetName, startRow, endRow, column) {
  const first = cellAddress(startRow, column, true);
  const last = cellAddress(endRow, column, true);
  const range = first === last ? first : first + ":" + last;
  return escapeXml("'" + escapeSpreadsheetText(sheetName).replaceAll("'", "''") + "'!" + range);
}

// src/infrastructure/adapters/workbooks/xlsx-format.ts
function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function coordinate(value) {
  return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0;
}
function positiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : void 0;
}
function nativeMetadata(nativeJson) {
  return nativeJson ? record(JSON.parse(nativeJson)) : {};
}
function cellSettings(native) {
  const cells = /* @__PURE__ */ new Map();
  if (Array.isArray(native.celldata)) {
    for (const entry of native.celldata) {
      const { r, c, v } = record(entry);
      if (Number.isInteger(r) && Number.isInteger(c)) {
        cells.set(cellAddress(coordinate(r), coordinate(c)), record(v));
      }
    }
  }
  return cells;
}
function nativeColor(value) {
  if (typeof value !== "string") {
    return void 0;
  }
  if (/^#[0-9a-f]{6}$/iu.test(value)) {
    return value;
  }
  if (/^#[0-9a-f]{3}$/iu.test(value)) {
    return value.replace(/([0-9a-f])/giu, "$1$1");
  }
  const channels = /^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/iu.exec(value);
  const parts = channels?.slice(1).map(Number);
  if (parts?.every((part) => part <= 255)) {
    return "#" + parts.map((part) => part.toString(16).padStart(2, "0")).join("");
  }
}
var alignments = {
  0: { horizontal: "center", vertical: "center" },
  1: { horizontal: "left", vertical: "top" },
  2: { horizontal: "right", vertical: "bottom" }
};
function fontSettings(cell) {
  const textColor = nativeColor(cell.fc);
  const backgroundColor = nativeColor(cell.bg);
  const fontFamily = typeof cell.ff === "string" ? cell.ff : void 0;
  const fontSize = positiveNumber(cell.fs);
  const underline = cell.un === 1 || cell.un === "1";
  const strikethrough = cell.cl === 1 || cell.cl === "1";
  return {
    ...textColor && { textColor },
    ...backgroundColor && { backgroundColor },
    ...fontFamily && { fontFamily },
    ...fontSize && { fontSize },
    ...cell.bl === 1 && { fontWeight: "bold" },
    ...cell.it === 1 && { fontStyle: "italic" },
    ...underline && { textDecoration: { underline: true, strikethrough } },
    ...!underline && strikethrough && { textDecoration: { strikethrough } }
  };
}
function cellAlignment(cell, numeric) {
  const align = alignments[Number(cell.ht)]?.horizontal;
  const alignVertical = alignments[Number(cell.vt)]?.vertical;
  const rotation = Number(cell.tr);
  const textRotation = [0, 45, -45, 90, -90].includes(rotation) ? rotation : void 0;
  return {
    align: align ?? (numeric ? "right" : void 0),
    ...alignVertical && { alignVertical },
    ...cell.tb !== void 0 && { wrap: Number(cell.tb) === 2 },
    ...textRotation !== void 0 && { textRotation }
  };
}
function cellFormat(cell) {
  const { fa } = record(cell.ct);
  if (typeof fa === "string" && fa !== "General") {
    return fa.replace(/^¥(?=[#0])/u, "[$\xA5-804]");
  }
}
function standardColumnWidth(native, column, estimatedWidth) {
  const config2 = record(native.config);
  const custom2 = positiveNumber(record(config2.columnlen)[String(column)]);
  return custom2 === void 0 ? estimatedWidth : Math.max(1, Math.min(255, custom2 / 7));
}
function rowHeight(native, row, estimatedHeight) {
  const config2 = record(native.config);
  const pixels = positiveNumber(record(config2.rowlen)[String(row)]);
  return pixels === void 0 ? estimatedHeight : Math.min(409, pixels * 0.75);
}
function frozenOptions(native, hasNative) {
  const frozen = record(native.frozen);
  const range = record(frozen.range);
  const { type } = frozen;
  const topRows = type === "row" || type === "both";
  const leftColumns = type === "column" || type === "both";
  const fixedRowRange = type === "rangeRow" || type === "rangeBoth";
  const fixedColumnRange = type === "rangeColumn" || type === "rangeBoth";
  return {
    stickyRowsCount: frozenCount(!hasNative || topRows, fixedRowRange, range.row_focus),
    stickyColumnsCount: frozenCount(leftColumns, fixedColumnRange, range.column_focus)
  };
}
function frozenCount(first, useRange, count) {
  if (first) {
    return 1;
  }
  return useRange ? coordinate(count) + 1 : void 0;
}
function mergedCell(native, row, column) {
  const { rs, cs } = record(
    record(record(native.config).merge)[String(row) + "_" + String(column)]
  );
  return { rowSpan: positiveNumber(rs), columnSpan: positiveNumber(cs) };
}
function validationFormula(value) {
  const range = /^(?:(?:'[^']+'|[^!,=]+)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?$/iu;
  const formula2 = value.replace(/^=/u, "");
  if (range.test(formula2)) {
    return formula2;
  }
  const options = value.split(",").filter(Boolean).join(",");
  if (options.length > 0 && options.length <= 255) {
    return '"' + options.replaceAll('"', '""') + '"';
  }
}
function dropdowns(native) {
  const rules = /* @__PURE__ */ new Map();
  for (const [key, entry] of Object.entries(record(native.dataVerification))) {
    const position = /^(\d+)_(\d+)$/u.exec(key);
    const rule = record(entry);
    if (!position || rule.type !== "dropdown" || typeof rule.value1 !== "string") {
      continue;
    }
    const formula2 = validationFormula(rule.value1);
    if (!formula2 || rule.type2) {
      continue;
    }
    const showError = Number(Boolean(rule.prohibitInput));
    const options = escapeXml(escapeSpreadsheetText(formula2));
    const template = `<dataValidation type="list" allowBlank="1" showDropDown="0" showErrorMessage="${showError}" sqref="__RANGE__"><formula1>${options}</formula1></dataValidation>`;
    const address = validationAddress(position);
    if (!address) {
      continue;
    }
    const existing = rules.get(template) ?? [];
    existing.push(address);
    rules.set(template, existing);
  }
  return validationMarkup(rules);
}
function validationAddress(position) {
  const row = Number(position[1]);
  const column = Number(position[2]);
  if (row < 1048576 && column < 16384) {
    return cellAddress(row, column);
  }
}
function validationMarkup(rules) {
  const entries = [];
  for (const [template, cells] of rules) {
    for (let offset = 0; offset < cells.length; offset += 128) {
      entries.push(template.replace("__RANGE__", cells.slice(offset, offset + 128).join(" ")));
    }
  }
  return entries.length ? `<dataValidations count="${entries.length}">${entries.join("")}</dataValidations>` : "";
}

// src/infrastructure/adapters/workbooks/xlsx-borders.ts
var sides = ["left", "right", "top", "bottom"];
var sideKeys = { left: "l", right: "r", top: "t", bottom: "b" };
var sharedSides = {
  left: { row: 0, column: -1, opposite: "right" },
  right: { row: 0, column: 1, opposite: "left" },
  top: { row: -1, column: 0, opposite: "bottom" },
  bottom: { row: 1, column: 0, opposite: "top" }
};
var styleNames = [
  void 0,
  "thin",
  "hair",
  "dotted",
  "dashed",
  "dashDot",
  "dashDotDot",
  "double",
  "medium",
  "mediumDashed",
  "mediumDashDot",
  "mediumDashDotDot",
  "slantDashDot",
  "thick"
];
var presets = {
  "border-all": () => true,
  "border-none": () => true,
  "border-outside": (edges, side) => Boolean(edges[side]),
  "border-inside": (edges, side) => !edges[side],
  "border-top": (edges, side) => side === "top" && Boolean(edges.top),
  "border-bottom": (edges, side) => side === "bottom" && Boolean(edges.bottom),
  "border-left": (edges, side) => side === "left" && Boolean(edges.left),
  "border-right": (edges, side) => side === "right" && Boolean(edges.right),
  "border-horizontal": (edges, side) => (side === "top" || side === "bottom") && !edges[side],
  "border-vertical": (edges, side) => (side === "left" || side === "right") && !edges[side]
};
function isIndex(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
function parseSpan(value) {
  if (!Array.isArray(value) || value.length !== 2) {
    return void 0;
  }
  const [first, last] = value;
  if (isIndex(first) && isIndex(last)) {
    return [Math.min(first, last), Math.max(first, last)];
  }
}
function border(style, color) {
  const index = typeof style === "number" || typeof style === "string" ? Number(style) : -1;
  const name = styleNames[index];
  return name ? { color: nativeColor(color) ?? "#000000", style: name } : null;
}
function cellRule(value) {
  const input = record(value);
  const { row_index: row, col_index: column } = input;
  if (!isIndex(row) || !isIndex(column)) {
    return void 0;
  }
  const overrides = Object.fromEntries(
    sides.map((side) => {
      const { style, color } = record(input[sideKeys[side]]);
      return [side, border(style, color)];
    })
  );
  if ("s" in input) {
    const { style, color } = record(input.s);
    overrides.diagonal = border(style, color);
  }
  return oneCell(row, column, overrides);
}
function oneCell(row, column, edges) {
  return { rows: [row, row], columns: [column, column], edges: () => edges };
}
function rangeRule(type, value, line) {
  const selection = record(value);
  const rows = parseSpan(selection.row);
  const columns = parseSpan(selection.column);
  if (type === "border-slash") {
    const row = isIndex(selection.row_focus) ? selection.row_focus : rows?.[0];
    const column = isIndex(selection.column_focus) ? selection.column_focus : columns?.[0];
    return row === void 0 || column === void 0 ? void 0 : oneCell(row, column, { diagonal: line });
  }
  if (!rows || !columns || !Object.hasOwn(presets, type)) {
    return void 0;
  }
  const applies = presets[type];
  return {
    rows,
    columns,
    edges(row, column) {
      const perimeter = {
        left: column === columns[0],
        right: column === columns[1],
        top: row === rows[0],
        bottom: row === rows[1]
      };
      const edges = {};
      for (const side of sides) {
        if (applies(perimeter, side)) {
          edges[side] = line;
        }
      }
      if (type === "border-none") {
        edges.diagonal = null;
      }
      return edges;
    }
  };
}
function parseRules(native) {
  const { borderInfo } = record(native.config);
  if (!Array.isArray(borderInfo)) {
    return [];
  }
  return borderInfo.flatMap((item) => {
    const rule = record(item);
    if (rule.rangeType === "cell") {
      const single = cellRule(rule.value);
      return single ? [single] : [];
    }
    if (rule.rangeType === "range" && typeof rule.borderType === "string" && Array.isArray(rule.range)) {
      const type = rule.borderType;
      const line = type === "border-none" ? null : border(rule.style, rule.color);
      return rule.range.flatMap((item2) => rangeRule(type, item2, line) ?? []);
    }
    return [];
  });
}
function inside(value, bounds) {
  return value >= bounds[0] && value <= bounds[1];
}
function within(rule, row, column) {
  return inside(row, rule.rows) && inside(column, rule.columns);
}
function sharedEdge(rule, row, column, side) {
  const neighbor = sharedSides[side];
  const neighborRow = row + neighbor.row;
  const neighborColumn = column + neighbor.column;
  if (within(rule, neighborRow, neighborColumn)) {
    return rule.edges(neighborRow, neighborColumn)[neighbor.opposite];
  }
}
function cellEdges(rules, row, column) {
  const result = {};
  for (const rule of rules) {
    const own2 = within(rule, row, column) ? rule.edges(row, column) : {};
    if ("diagonal" in own2) {
      result.diagonal = own2.diagonal ?? null;
    }
    for (const side of sides) {
      const shared = side in result ? sharedEdge(rule, row, column, side) : void 0;
      const changed = side in own2 ? own2[side] : shared;
      if (changed !== void 0) {
        result[side] = changed;
      }
    }
  }
  return result;
}
function excelEdges(edges) {
  return {
    ..."left" in edges && {
      leftBorderStyle: edges.left?.style,
      leftBorderColor: edges.left?.color
    },
    ..."right" in edges && {
      rightBorderStyle: edges.right?.style,
      rightBorderColor: edges.right?.color
    },
    ..."top" in edges && { topBorderStyle: edges.top?.style, topBorderColor: edges.top?.color },
    ..."bottom" in edges && {
      bottomBorderStyle: edges.bottom?.style,
      bottomBorderColor: edges.bottom?.color
    }
  };
}
function sheetBorders(native) {
  const rules = parseRules(native);
  const positions = diagonalPositions(rules);
  const row = (rowIndex) => {
    const rowRules = rules.filter(({ rows }) => rowIndex >= rows[0] - 1 && rowIndex <= rows[1] + 1);
    return (column) => {
      const cell = cellEdges(rowRules, rowIndex, column);
      return { edges: excelEdges(cell), diagonal: cell.diagonal };
    };
  };
  return { row, positions };
}
function diagonalPositions(rules) {
  const positions = /* @__PURE__ */ new Map();
  for (const rule of rules) {
    const [firstRow, lastRow] = rule.rows;
    const [firstColumn, lastColumn] = rule.columns;
    const oneCell2 = firstRow === lastRow && firstColumn === lastColumn;
    const withinLimits = firstRow <= maxWorkbookRows && firstColumn < maxWorkbookColumns;
    if (!oneCell2 || !withinLimits || !rule.edges(firstRow, firstColumn).diagonal) {
      continue;
    }
    const columns = positions.get(firstRow) ?? /* @__PURE__ */ new Set();
    columns.add(firstColumn);
    positions.set(firstRow, columns);
  }
  return positions;
}

// src/infrastructure/adapters/workbooks/xlsx-charts.ts
var chartNamespace = "http://schemas.openxmlformats.org/drawingml/2006/chart";
var drawNamespace = "http://schemas.openxmlformats.org/drawingml/2006/main";
var relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
var chartContentType = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
var emuPerPixel = 9525;
var categoryAxis = "100000";
var valueAxis = "100001";
var seriesColors = ["2A5C58", "E48A17", "7199B7", "688F73", "9383BD", "CC6057"];
function scalar2(cell) {
  return cell && typeof cell === "object" ? cell.value : cell ?? null;
}
function sheetCell(sheet, row, column) {
  if (row === 0) {
    return sheet.columns[column]?.name ?? null;
  }
  return scalar2(sheet.rows[row - 1]?.values[column]);
}
function spreadsheetString(value) {
  return escapeXml(escapeSpreadsheetText(value));
}
function getChartSeries({ source, type }, sheet) {
  const { startRow, endRow, startColumn, endColumn } = source;
  const dataStart = startRow + 1;
  const hasLabels = startColumn < endColumn;
  const categoryReference = hasLabels ? worksheetReference(sheet.name, dataStart, endRow, startColumn) : void 0;
  const categories = Array.from(
    { length: endRow - startRow },
    (_, index) => hasLabels ? String(sheetCell(sheet, dataStart + index, startColumn) ?? "") : String(index + 1)
  );
  const result = [];
  for (let column = Number(hasLabels) + startColumn; column <= endColumn; column += 1) {
    const values = categories.map((_, index) => sheetCell(sheet, dataStart + index, column));
    if (!values.some((value) => typeof value === "number" && Number.isFinite(value))) {
      continue;
    }
    result.push({
      title: String(sheetCell(sheet, startRow, column) ?? cellAddress(startRow, column)),
      titleReference: worksheetReference(sheet.name, startRow, startRow, column),
      categories,
      categoryReference,
      values,
      valuesReference: worksheetReference(sheet.name, dataStart, endRow, column)
    });
    if (type === "pie") {
      break;
    }
  }
  return result;
}
function points(values, format) {
  const items = values.map((value, index) => {
    const text = format(value);
    return text === void 0 ? "" : `<c:pt idx="${index}"><c:v>${text}</c:v></c:pt>`;
  });
  return `<c:ptCount val="${values.length}"/>${items.join("")}`;
}
function stringReference(reference, labels) {
  const cache = points(labels, spreadsheetString);
  if (!reference) {
    return `<c:strLit>${cache}</c:strLit>`;
  }
  return `<c:strRef><c:f>${reference}</c:f><c:strCache>${cache}</c:strCache></c:strRef>`;
}
function numberReference(reference, values) {
  return `<c:numRef><c:f>${reference}</c:f><c:numCache><c:formatCode>General</c:formatCode>` + points(
    values,
    (value) => typeof value === "number" && Number.isFinite(value) ? String(value) : void 0
  ) + "</c:numCache></c:numRef>";
}
function chartFill(color) {
  return `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
}
function seriesStyle(type, index, segments) {
  if (type === "pie") {
    return seriesColors.slice(0, segments).map(
      (color, point) => `<c:dPt><c:idx val="${point}"/><c:spPr>${chartFill(color)}</c:spPr></c:dPt>`
    ).join("");
  }
  const fill = chartFill(seriesColors[index % seriesColors.length]);
  const shape = `<c:spPr>${fill}</c:spPr>`;
  if (type === "line") {
    return `<c:spPr><a:ln w="25400">${fill}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/>${shape}</c:marker>`;
  }
  return shape;
}
function seriesXml(series, type, index) {
  const title = stringReference(series.titleReference, [series.title]);
  const labels = stringReference(series.categoryReference, series.categories);
  const values = numberReference(series.valuesReference, series.values);
  return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx>${title}</c:tx>` + seriesStyle(type, index, series.values.length) + `<c:cat>${labels}</c:cat><c:val>${values}</c:val></c:ser>`;
}
function axis(id, position, crossId, grid = "") {
  return `<c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${position}"/>${grid}<c:tickLblPos val="nextTo"/><c:crossAx val="${crossId}"/><c:crosses val="autoZero"/>`;
}
function axesXml(type) {
  const horizontal = type === "bar";
  const grid = '<c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/>';
  return "<c:catAx>" + axis(categoryAxis, horizontal ? "l" : "b", valueAxis) + '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx>' + axis(valueAxis, horizontal ? "b" : "l", categoryAxis, grid) + '<c:crossBetween val="between"/></c:valAx>';
}
function chartPlot(type, content) {
  if (type === "pie") {
    return `<c:pieChart><c:varyColors val="1"/>${content}</c:pieChart>`;
  }
  const line = type === "line";
  const chart2 = line ? "lineChart" : "barChart";
  const direction = type === "column" ? "col" : "bar";
  const grouping = line ? '<c:grouping val="standard"/>' : `<c:barDir val="${direction}"/><c:grouping val="clustered"/>`;
  const style = line ? '<c:marker val="1"/>' : '<c:gapWidth val="90"/>';
  return `<c:${chart2}>${grouping}<c:varyColors val="0"/>${content}${style}<c:axId val="${categoryAxis}"/><c:axId val="${valueAxis}"/></c:${chart2}>` + axesXml(type);
}
function chartTitle(title) {
  return "<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>" + spreadsheetString(title) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>';
}
function chartXml(chart2, sheet) {
  const allSeries = getChartSeries(chart2, sheet);
  const content = allSeries.map((series, index) => seriesXml(series, chart2.type, index)).join("");
  const legend = allSeries.length > 1 || chart2.type === "pie" ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="${chartNamespace}" xmlns:a="${drawNamespace}" xmlns:r="${relationships}"><c:lang val="zh-CN"/><c:chart>` + chartTitle(chart2.title) + "<c:plotArea><c:layout/>" + chartPlot(chart2.type, content) + "</c:plotArea>" + legend + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>';
}
var chartNamespaces = `xmlns:c="${chartNamespace}" xmlns:r="${relationships}"`;
function chartAnchor({ title, position }, index) {
  const id = index + 1;
  const columnOffset = Math.round((position.offsetX ?? 0) * emuPerPixel);
  const rowOffset = Math.round((position.offsetY ?? 0) * emuPerPixel);
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${position.column}</xdr:col><xdr:colOff>${columnOffset}</xdr:colOff><xdr:row>${position.row}</xdr:row><xdr:rowOff>${rowOffset}</xdr:rowOff></xdr:from><xdr:ext cx="3429000" cy="2333625"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${spreadsheetString(title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${chartNamespace}"><c:chart ${chartNamespaces} r:id="rId${id}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
}
function nativeCharts(sheets) {
  const bySheet = sheets.map(
    (sheet, sheetIndex) => (sheet.charts ?? []).map((chart2, index) => ({
      chart: chart2,
      sheet,
      file: `chart${sheetIndex + 1}_${index + 1}.xml`
    }))
  );
  const all = bySheet.flat();
  return {
    contentTypes: all.map(
      ({ file }) => '<Override PartName="/xl/charts/' + file + '" ContentType="' + chartContentType + '"/>'
    ).join(""),
    drawing(sheetIndex) {
      return (bySheet[sheetIndex] ?? []).map(({ chart: chart2 }, index) => chartAnchor(chart2, index)).join("");
    },
    drawingRelationships(sheetIndex) {
      return (bySheet[sheetIndex] ?? []).map(
        ({ file }, index) => `<Relationship Id="rId${index + 1}" Type="${relationships}/chart" Target="../charts/${file}"/>`
      ).join("");
    },
    files() {
      return Object.fromEntries(
        all.map(({ file, chart: chart2, sheet }) => ["xl/charts/" + file, chartXml(chart2, sheet)])
      );
    }
  };
}

// src/infrastructure/adapters/workbooks/xlsx-diagonals.ts
var worksheetCell = /<c r="([A-Z]+[0-9]+)" s="([0-9]+)"/gu;
var borderElement = /<border(?:\s[^>]*)?>[\s\S]*?<\/border>/gu;
var styleElement = /<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/gu;
function worksheetXml(read, index) {
  const name = "xl/worksheets/sheet" + String(index + 1) + ".xml";
  const xml = read(name);
  if (typeof xml !== "string") {
    throw new Error("Missing worksheet part for diagonal border export.");
  }
  return { name, xml };
}
function nextStyleId(worksheets) {
  let highest = 0;
  for (const { xml } of worksheets) {
    for (const cell of xml.matchAll(worksheetCell)) {
      highest = Math.max(highest, Number(cell[2]));
    }
  }
  return highest + 1;
}
function planStyles(diagonals, read) {
  const worksheets = diagonals.map((_, index) => worksheetXml(read, index));
  const firstStyle = nextStyleId(worksheets);
  const copies = [];
  const styleIds = /* @__PURE__ */ new Map();
  const sheets = {};
  for (const [index, { name, xml }] of worksheets.entries()) {
    const diagonal = diagonals[index];
    if (!diagonal.size) {
      continue;
    }
    sheets[name] = xml.replace(worksheetCell, (cell, address, style) => {
      const border2 = diagonal.get(address);
      if (!border2) {
        return cell;
      }
      const key = JSON.stringify([style, border2.style, border2.color]);
      let styleId = styleIds.get(key);
      if (styleId === void 0) {
        styleId = firstStyle + copies.length;
        styleIds.set(key, styleId);
        copies.push({ styleId: Number(style), border: border2 });
      }
      return '<c r="' + address + '" s="' + String(styleId) + '"';
    });
  }
  return { copies, firstStyle, sheets };
}
function elements(parentXml, pattern) {
  return [...parentXml.matchAll(pattern)].map(([xml]) => xml);
}
function diagonalBorder(existing, { style, color }) {
  const rgb = color.slice(1).toUpperCase();
  const diagonal = `<diagonal style="${style}"><color rgb="FF${rgb}"/></diagonal>`;
  return existing.replace(/^<border\b/u, '<border diagonalDown="1"').replace("<diagonal/>", diagonal);
}
function copyStyle(style, borderId) {
  return style.replace(/\s(?:borderId|applyBorder)="[0-9]+"/gu, "").replace(/^<xf\b/u, '<xf borderId="' + String(borderId) + '" applyBorder="1"');
}
function combineStyles(xml, { firstStyle, copies }) {
  if (!copies.length) {
    return xml;
  }
  const borders = elements(xml, borderElement);
  const sourceXfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/u.exec(xml)?.[1] ?? "";
  const xfs = elements(sourceXfs, styleElement);
  if (xfs.length !== firstStyle) {
    throw new Error("Worksheet and stylesheet disagree on the number of original cell styles.");
  }
  const newBorders = /* @__PURE__ */ new Map();
  const additionalXfs = copies.map(({ styleId, border: border2 }) => {
    const original = xfs[styleId];
    const borderIndex = Number(/\bborderId="([0-9]+)"/u.exec(original)?.[1] ?? 0);
    const updated = diagonalBorder(borders[borderIndex], border2);
    let borderId = newBorders.get(updated);
    if (borderId === void 0) {
      borderId = borders.length + newBorders.size;
      newBorders.set(updated, borderId);
    }
    return copyStyle(original, borderId);
  });
  const bordersXml = [...newBorders.keys()].join("");
  const stylesXml = additionalXfs.join("");
  return xml.replace(
    /<borders count="([0-9]+)">([\s\S]*?)<\/borders>/u,
    (_, count, contents) => `<borders count="${Number(count) + newBorders.size}">${contents}${bordersXml}</borders>`
  ).replace(
    /<cellXfs count="([0-9]+)">([\s\S]*?)<\/cellXfs>/u,
    (_, count, contents) => `<cellXfs count="${Number(count) + additionalXfs.length}">${contents}${stylesXml}</cellXfs>`
  );
}
function nativeDiagonals(diagonals) {
  let plan;
  return {
    worksheets(read) {
      if (!diagonals.some((sheet) => sheet.size > 0)) {
        return {};
      }
      plan = planStyles(diagonals, read);
      return plan.sheets;
    },
    styles(xml) {
      return plan ? combineStyles(xml, plan) : xml;
    }
  };
}

// src/infrastructure/adapters/workbooks/xlsx.ts
var wideCharacter = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\u3000-\u303f\uff01-\uff60]/u;
var titleStyle = {
  fontWeight: "bold",
  backgroundColor: "#263748",
  textColor: "#FFFFFF",
  rightBorderStyle: "thin",
  rightBorderColor: "#425465",
  alignVertical: "center",
  wrap: true
};
var dataStyle = {
  textColor: "#243447",
  bottomBorderStyle: "thin",
  bottomBorderColor: "#E3EAF0",
  rightBorderStyle: "thin",
  rightBorderColor: "#E3EAF0",
  alignVertical: "center",
  wrap: true
};
function formula(cell) {
  return cell !== null && typeof cell === "object";
}
function displayLines(cell) {
  const value = formula(cell) ? cell.value : cell;
  return value === null ? [] : String(value).split(/\r\n|\r|\n/u);
}
function textWidth(line) {
  let width = 0;
  for (const character of line) {
    if (character === "	") {
      width += 4;
    } else {
      width += wideCharacter.test(character) ? 2 : 1;
    }
  }
  return width;
}
function measureColumnWidths(sheet) {
  const twoColumns = sheet.columns.length === 2;
  const minimumWidth = twoColumns ? 22 : 13;
  return sheet.columns.map(({ name }, index) => {
    const wideSecondColumn = twoColumns && index === 1;
    const widthLimit = wideSecondColumn ? 64 : 52;
    let widest = textWidth(name);
    for (const row of sheet.rows) {
      for (const line of displayLines(row.values[index] ?? null)) {
        widest = Math.max(widest, textWidth(line));
      }
      if (widest >= widthLimit) {
        break;
      }
    }
    const widthFloor = wideSecondColumn ? 51 : minimumWidth;
    return Math.min(widthLimit, Math.max(widthFloor, Math.ceil(widest * 1.08 + 4)));
  });
}
function measureRowHeight(values, widths, header) {
  let lines = 1;
  values.forEach((value, index) => {
    const usableWidth = widths[index] - 4;
    const wrapped = displayLines(value).reduce(
      (count, line) => count + Math.max(1, Math.ceil(textWidth(line) / usableWidth)),
      0
    );
    lines = Math.max(lines, wrapped);
  });
  return Math.min(390, (header ? 32 : 25) + (lines - 1) * 16);
}
function cellValue(cell, format) {
  if (formula(cell)) {
    return { value: excelFormula(cell.formula), type: "Formula", format };
  }
  if (typeof cell === "string") {
    return { value: escapeSpreadsheetText(cell), format: format === "@" ? format : void 0 };
  }
  if (typeof cell === "boolean") {
    return { value: cell };
  }
  if (cell === null && format === "@") {
    return { type: String, format };
  }
  return { value: cell ?? void 0, type: Number, format };
}
function styledSheet(sheet, native) {
  const formulas = /* @__PURE__ */ new Map();
  const cells = cellSettings(native);
  const borders = sheetBorders(native);
  const diagonals = /* @__PURE__ */ new Map();
  const widths = measureColumnWidths(sheet).map(
    (width, column) => standardColumnWidth(native, column, width)
  );
  function styledRow(values, rowIndex) {
    const header = rowIndex === 0;
    const rowBorders = borders.row(rowIndex);
    const height = rowHeight(native, rowIndex, measureRowHeight(values, widths, header));
    const style = header ? titleStyle : { ...dataStyle, backgroundColor: rowIndex % 2 === 1 ? "#FFFFFF" : "#F2F5F8" };
    const cellsWithDiagonals = [...values];
    for (const column of borders.positions.get(rowIndex) ?? []) {
      if (column >= values.length && rowBorders(column).diagonal) {
        cellsWithDiagonals[column] = null;
      }
    }
    return cellsWithDiagonals.map((cell, column) => {
      const address = cellAddress(rowIndex, column);
      if (formula(cell)) {
        formulas.set(address, cell.value);
      }
      const settings = cells.get(address) ?? {};
      const { edges, diagonal } = rowBorders(column);
      if (diagonal) {
        diagonals.set(address, diagonal);
      }
      const format = cellFormat(settings);
      const value = formula(cell) ? cell.value : cell;
      return {
        ...style,
        ...edges,
        ...fontSettings(settings),
        ...cellAlignment(settings, typeof value === "number"),
        ...mergedCell(native, rowIndex, column),
        ...cellValue(cell, format),
        height: column === 0 ? height : void 0
      };
    });
  }
  const rowCount = Math.max(sheet.rows.length, ...borders.positions.keys());
  const data = [
    styledRow(
      sheet.columns.map(({ name }) => name),
      0
    ),
    ...Array.from(
      { length: rowCount },
      (_, index) => styledRow(sheet.rows[index]?.values ?? [], index + 1)
    )
  ];
  return {
    formulas,
    native,
    diagonals,
    options: {
      sheet: sheet.name,
      ...frozenOptions(native, sheet.nativeJson !== void 0),
      showGridLines: native.showGridLines === true || native.showGridLines === 1,
      columns: widths.map((width) => ({ width })),
      data
    }
  };
}
function cacheXml(formulas, xml) {
  if (!formulas.size) {
    return xml;
  }
  return xml.replace(
    /<c r="([A-Z]+[0-9]+)"([^>]*)>(<f>[\s\S]*?<\/f>)<\/c>/gu,
    (markup, address, attributes, expression) => {
      const value = formulas.get(address);
      if (value === void 0 || value === null) {
        return markup;
      }
      return `<c r="${address}"${attributes}${cacheType(value)}>${expression}<v>${cacheValue(value)}</v></c>`;
    }
  );
}
function cacheType(value) {
  if (typeof value === "string") {
    return ' t="str"';
  }
  return typeof value === "boolean" ? ' t="b"' : "";
}
function cacheValue(value) {
  if (typeof value === "string") {
    return escapeXml(escapeSpreadsheetText(value));
  }
  return typeof value === "boolean" ? String(Number(value)) : String(value);
}
function workbookFeatures(sheets, styled) {
  const charts = nativeCharts(sheets);
  const diagonal = nativeDiagonals(styled.map(({ diagonals }) => diagonals));
  return {
    files: {
      transform: {
        "[Content_Types].xml": { insert: () => charts.contentTypes },
        "xl/styles.xml": {
          transform(content) {
            return diagonal.styles(content).replace(
              "<cellXfs ",
              '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs '
            ).replace(
              "</cellXfs>",
              '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
            );
          }
        },
        "xl/workbook.xml": {
          transformElementAttributes(tag, attributes) {
            if (tag === "calcPr") {
              return { calcMode: "auto", fullCalcOnLoad: 1 };
            }
            const name = attributes.name;
            return tag === "sheet" && typeof name === "string" ? { ...attributes, name: escapeSpreadsheetText(name) } : attributes;
          }
        },
        "xl/worksheets/sheet{id}.xml": {
          transform(content, _sheet, { sheetIndex }) {
            const { native, formulas } = styled[sheetIndex];
            const validation = dropdowns(native);
            const result = cacheXml(formulas, content);
            return validation ? result.replace(/<(?:pageMargins|pageSetup|drawing)\b/u, (tag) => validation + tag) : result;
          }
        },
        "xl/drawings/drawing{id}.xml": {
          insert: (_sheet, { sheetIndex }) => charts.drawing(sheetIndex)
        },
        "xl/drawings/_rels/drawing{id}.xml.rels": {
          insert: (_sheet, { sheetIndex }) => charts.drawingRelationships(sheetIndex)
        }
      },
      write: {
        files: (_sheets, archive) => ({
          ...charts.files(),
          ...diagonal.worksheets((name) => archive.read(name))
        })
      }
    }
  };
}
async function exportWorkbookXlsx(snapshot) {
  const metadata = snapshot.sheets.map(({ nativeJson }) => nativeMetadata(nativeJson));
  const styled = snapshot.sheets.map((sheet, index) => styledSheet(sheet, metadata[index]));
  const workbook = writeXlsxFile(
    styled.map(({ options }) => options),
    {
      features: [workbookFeatures(snapshot.sheets, styled)],
      fontFamily: "Arial",
      fontSize: 11
    }
  );
  return new Uint8Array(await workbook.toArrayBuffer());
}

// src/infrastructure/adapters/workbooks/html.ts
var maximumFileBytes = 32 * 1024 * 1024;

// src/bootstrap/workbook-export-worker.ts
var channel = parentPort;
if (!channel) {
  throw new Error("The workbook exporter requires a worker channel.");
}
channel.on("message", (snapshot) => {
  exportWorkbookXlsx(snapshot).then((bytes) => channel.postMessage(bytes, [bytes.buffer])).catch(
    (error2) => channel.postMessage(error2 instanceof Error ? error2 : new Error("Workbook export failed."))
  );
});
