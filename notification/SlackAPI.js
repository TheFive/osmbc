import axios from "axios";


import config from "../config.js";
import util from "../util/util.js";





class SlackAPI {
  constructor(hookUrl, httpProxyOptions) {
    this.hook_url = hookUrl;
    this.http_proxy_options = httpProxyOptions;
  }

  // the address of a webhook is a secret, the log gets only the server
  static compactMessageContext(message, hookUrl) {
    return {
      text: message?.text,
      channel: message?.channel,
      username: message?.username,
      hook: util.originOf(hookUrl)
    };
  }

  send(message, cb) {
    if (!message.text) {
      if (cb) cb(null, { message: "No text specified" }, null);
      return;
    }

    const command = this.hook_url;
    const body = {
      text: message.text
    };

    if (message.username) { body.username = message.username; }
    if (message.channel) { body.channel = message.channel; }
    if (message.icon_url) { body.icon_url = message.icon_url; }
    if (message.icon_emoji) { body.icon_emoji = message.icon_emoji; }
    if (message.attachments) { body.attachments = message.attachments; }
    if (message.unfurl_links) { body.unfurl_links = message.unfurl_links; }
    if (message.link_names) { body.link_names = message.link_names; }

    let err = null;
    axios.post(command, body)
      .then(response => {
        if (response.data !== "ok") {
          err = { message: response.data };
          config.logger.error(JSON.stringify(util.summarizeError(err, { hook: util.originOf(command) })));
          config.logger.error(JSON.stringify(SlackAPI.compactMessageContext(message, command)));
        }
        if (cb) return cb(null, err, body);
      })
      .catch(error => {
        err = error;
        config.logger.error(JSON.stringify(util.summarizeError(error, { hook: util.originOf(command) })));
        config.logger.error(JSON.stringify(SlackAPI.compactMessageContext(message, command)));
        if (cb) return cb(null, err, body);
      });
  }
}




export default SlackAPI;
