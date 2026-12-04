Source: https://docs.followupboss.com/reference/calls-post

---
updatedAt: 2026-11-10T14:09:18.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /calls

Add a call.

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
    "/calls": {
      "post": {
        "summary": "/calls",
        "description": "Add a call.",
        "operationId": "calls-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "personId",
                  "phone",
                  "isIncoming"
                ],
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The ID of a person associated with this call.",
                    "format": "int32"
                  },
                  "phone": {
                    "type": "string",
                    "description": "The phone number this call was made to or from."
                  },
                  "isIncoming": {
                    "type": "boolean",
                    "description": "Sets this as an incoming or outgoing call."
                  },
                  "note": {
                    "type": "string",
                    "description": "The log message entered for this call."
                  },
                  "outcome": {
                    "type": "string",
                    "description": "The outcome of the call, which can be one of `Interested`, `Not Interested`, `Left Message`, `No Answer`, `Busy` or `Bad Number`."
                  },
                  "duration": {
                    "type": "integer",
                    "description": "Length of the call in seconds.",
                    "format": "int32"
                  },
                  "toNumber": {
                    "type": "string",
                    "description": "The phone number this call was made to."
                  },
                  "fromNumber": {
                    "type": "string",
                    "description": "The phone number this call was made from."
                  },
                  "userId": {
                    "type": "integer",
                    "description": "The ID of the user that made or received a call. (This can only be set by administrators, otherwise the currently logged in user's ID is used.)",
                    "format": "int32"
                  },
                  "recordingUrl": {
                    "type": "string",
                    "description": "The URL for the call recording."
                  }
                }
              },
              "examples": {
                "JSON Example": {
                  "value": {
                    "phone": "555-405-0815",
                    "personId": 12254,
                    "note": "John didn't have time to talk, call back on friday",
                    "outcome": "Interested",
                    "isIncoming": 0,
                    "duration": 63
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
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
