Source: https://docs.followupboss.com/reference/pipelines-post

---
updatedAt: 2026-11-10T14:09:56.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /pipelines

Add a pipeline.

> 🚧 Require owner permissions
>
> Only the owner has access to create and modify pipelines.

> 📘 Order Weights
>
> You can create a custom sort order by setting the `orderWeight` field. For example, if you have one option with an `orderWeight` of 10000 and another of 11000, you can create a new stage with an `orderWeight` of 10500 that would be placed between them.
>
> However, once the stage has been created, the `orderWeight` for all stages will be recalculated to enforce the new ordering with gaps of 1000. In the previous example, that means the value that was at 11000 will be moved to 12000 and the new one created at 10500 becomes 11000.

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
    "/pipelines": {
      "post": {
        "summary": "/pipelines",
        "description": "Add a pipeline.",
        "operationId": "pipelines-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "Name of the pipeline."
                  },
                  "description": {
                    "type": "string",
                    "description": "Description of the pipeline."
                  },
                  "stages": {
                    "type": "array",
                    "description": "An array of stage objects that should be associated with the pipeline.",
                    "items": {
                      "properties": {
                        "name": {
                          "type": "string"
                        },
                        "description": {
                          "type": "string"
                        },
                        "orderWeight": {
                          "type": "integer",
                          "format": "int32"
                        },
                        "color": {
                          "type": "string"
                        },
                        "closedStage": {
                          "type": "boolean",
                          "default": false
                        }
                      },
                      "required": [
                        "name",
                        "closedStage"
                      ],
                      "type": "object"
                    }
                  },
                  "orderWeight": {
                    "type": "integer",
                    "description": "Set this value to enforce a specific sort order.",
                    "format": "int32"
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "Buyer pipeline",
                    "description": "A pipeline for buyers",
                    "orderWeight": 1000,
                    "stages": [
                      {
                        "name": "First Stage",
                        "description": "",
                        "orderWeight": 1000,
                        "color": "#FFFFFF",
                        "closedStage": false
                      },
                      {
                        "name": "Second Stage",
                        "description": "",
                        "orderWeight": 2000,
                        "closedStage": true
                      }
                    ]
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
                    "value": "{\n\t\"name\": \"Buyer pipeline\",\n\t\"description\": \"A pipeline for buyers\",\n  \"orderWeight\": 1000,\n  \"stages\": [\n        {\n          \"name\": \"First Stage\",\n          \"description\": \"\",\n          \"orderWeight\": 1000,\n          \"color\": \"#FFFFFF\",\n          \"closedStage\": false\n        },\n        {\n          \"name\": \"Second Stage\",\n          \"description\": \"\",\n          \"orderWeight\": 2000,\n          \"closedStage\": true\n        }\n    ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "name": {
                      "type": "string",
                      "example": "Buyer pipeline"
                    },
                    "description": {
                      "type": "string",
                      "example": "A pipeline for buyers"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 1000,
                      "default": 0
                    },
                    "stages": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "name": {
                            "type": "string",
                            "example": "First Stage"
                          },
                          "description": {
                            "type": "string",
                            "example": ""
                          },
                          "orderWeight": {
                            "type": "integer",
                            "example": 1000,
                            "default": 0
                          },
                          "color": {
                            "type": "string",
                            "example": "#FFFFFF"
                          },
                          "closedStage": {
                            "type": "boolean",
                            "example": false,
                            "default": true
                          }
                        }
                      }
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
