Source: https://docs.followupboss.com/reference/textmessagetemplates-merge

---
updatedAt: 2026-11-10T14:09:37.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessageTemplates/merge

Merge a text message template with multiple recipients.

If you are merging a group text, you can include details about all recipients in the "recipients" field.  This field should have a "to" field with all the recipients, and optionally a "from" field, although that is currently unused.

The "recipients.to" field should be an array of recipients, with each entry containing the phone number of that recipient, and optionally their name.

The first recipient in this list which matches either the Person ID or one of their relationships will be used for all %contact\_\*% merge fields.  The %contact\_rels\_first\_name% field will return the list of first names.

For example, the request body above is merged as follows:

* %contact\_name% is replaced with "Bob Alvarez"
* %contact\_rels\_first\_name% is replaced with "Bob, Alice and Carol"

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/textMessageTemplates/merge": {
      "post": {
        "summary": "/textMessageTemplates/merge",
        "description": "Merge a text message template with multiple recipients.",
        "operationId": "textmessagetemplates-merge",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "templateId"
                ],
                "properties": {
                  "templateId": {
                    "type": "integer",
                    "description": "The ID of the text message template.",
                    "format": "int32"
                  },
                  "personId": {
                    "type": "integer",
                    "description": "Person ID to use for merge fields like %contact_name%.",
                    "format": "int32"
                  },
                  "recipients": {
                    "type": "object",
                    "description": "List of recipients of this text message.",
                    "properties": {
                      "to": {
                        "type": "array",
                        "items": {
                          "properties": {
                            "name": {
                              "type": "string"
                            },
                            "phone": {
                              "type": "string"
                            }
                          },
                          "type": "object"
                        }
                      }
                    }
                  }
                }
              },
              "examples": {
                "Request Body": {
                  "value": {
                    "templateId": 31,
                    "mergePersonId": 1213,
                    "recipients": {
                      "to": [
                        {
                          "name": "Bob Alvarez",
                          "phone": "+14075558075"
                        },
                        {
                          "name": "Alice Alvarez",
                          "phone": "+14075558710"
                        },
                        {
                          "name": "Carol Alvarez",
                          "phone": "+14075551643"
                        },
                        {
                          "phone": "+14075556097"
                        }
                      ]
                    }
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"mergedTemplate\"; \"Hey Bob, Alice and Carol...\"\n}"
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
