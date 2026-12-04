Source: https://docs.followupboss.com/reference/deals-id-get

---
updatedAt: 2026-11-10T14:09:59.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /deals/:id

Retrieve a deal by id.

> 🚧 Deals Custom Fields
>
> Note that any [Deals Custom Fields](dealcustomfields-get) that have been created will also be returned using the `name` property and associated value (text, date, integer, or dropdown selection) of the deals custom field in the JSON response. This is denoted sample response as the 'customField' properties.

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
    "/deals/{id}": {
      "get": {
        "summary": "/deals/:id",
        "description": "Retrieve a deal by id.",
        "operationId": "deals-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the deal.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n      \"pipelineId\": 100,\n      \"stageId\": 16,\n      \"enteredStageAt\": \"2017-04-14T18:31:20Z\",\n      \"id\": 2146,\n      \"name\": \"adding deal\",\n      \"type\": 0,\n      \"status\": \"Active\",\n      \"price\": 216000,\n      \"createdAt\": \"2017-04-14T18:31:19Z\",\n      \"orderWeight\": 6000,\n      \"description\": \"A deal for an example\",\n      \"projectedCloseDate\": null,\n      \"people\": [\n        {\n          \"id\": 10,\n          \"name\": \"Yolanda Smith\",\n          \"avatar\": \"\"\n        }\n      ],\n      \"users\": [\n    \t\t{\n     \t\t \t\"id\": 1,\n      \t\t\"name\": \"John Smith\"\n    \t\t}\n  \t\t],\n      \"customField1\": \"A sample custom field.\",\n      \"customField2\": \"2021-04-01T18:48:19Z\",\n      \"customField3\": 3,\n      \"customField4\": \"A sample dropdown selection.\",\n  \t\t\"agentCommission\": 50,\n  \t\t\"teamCommission\": 50\n    }"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "pipelineId": {
                      "type": "integer",
                      "example": 100,
                      "default": 0
                    },
                    "stageId": {
                      "type": "integer",
                      "example": 16,
                      "default": 0
                    },
                    "enteredStageAt": {
                      "type": "string",
                      "example": "2017-04-14T18:31:20Z"
                    },
                    "id": {
                      "type": "integer",
                      "example": 2146,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "adding deal"
                    },
                    "type": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "status": {
                      "type": "string",
                      "example": "Active"
                    },
                    "price": {
                      "type": "integer",
                      "example": 216000,
                      "default": 0
                    },
                    "createdAt": {
                      "type": "string",
                      "example": "2017-04-14T18:31:19Z"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 6000,
                      "default": 0
                    },
                    "description": {
                      "type": "string",
                      "example": "A deal for an example"
                    },
                    "projectedCloseDate": {},
                    "people": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 10,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Yolanda Smith"
                          },
                          "avatar": {
                            "type": "string",
                            "example": ""
                          }
                        }
                      }
                    },
                    "users": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "John Smith"
                          }
                        }
                      }
                    },
                    "customField1": {
                      "type": "string",
                      "example": "A sample custom field."
                    },
                    "customField2": {
                      "type": "string",
                      "example": "2021-04-01T18:48:19Z"
                    },
                    "customField3": {
                      "type": "integer",
                      "example": 3,
                      "default": 0
                    },
                    "customField4": {
                      "type": "string",
                      "example": "A sample dropdown selection."
                    },
                    "agentCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    },
                    "teamCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    }
                  }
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
